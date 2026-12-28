// レポートの ```chart フェンスの中身（Chart.js の設定を JSON で書いたもの）をグラフとして描く。
// Chart.js を読み込んで画面の配色へ寄せるのは `loadChart`・`themeChart` で、ここが持つのはフェンスの中身を config として渡すところと、紙に出す明るい側の画を持つところ。

import clsx from "clsx"
import {
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type Ref,
} from "react"
import { z } from "zod"

import { parseJsonWith } from "../../../../shared/utils/parse-json.ts"
import { VisuallyHidden } from "../../../components/ui/visually-hidden/visually-hidden.tsx"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { prefersReducedMotionNow } from "../../../stores/gear-preference-seed.ts"
import { mergeRefs } from "../../../utils/merge-ref.ts"
import { useSeenOnce } from "../hooks/use-seen-once.ts"
import { printMark } from "../print-mark.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { nextChartItem } from "./chart-item-key.ts"
import { tooltipControlOf, type ChartTooltipControl } from "./chart-tooltip.ts"
import { loadChart, paintChartImage, screenConfig, themeChart } from "./chart.ts"
import { hasDrawnChart, rememberDrawnChart } from "./drawn-chart.ts"
import { useFigureCaption } from "./figure-caption.tsx"
import styles from "./report-notation.module.css"
import { onScreenMedia } from "./screen-media.ts"

type ChartBlockProps = {
  /** ```chart フェンスの中身（Chart.js の設定を JSON で書いたもの。最上位の `tsukumo` は入れ物の高さで、Chart.js へは渡さない）。 */
  readonly spec: string
  /** 外から項目の札を出す・消すための手続きの受け口。 */
  readonly controlRef?: Ref<ChartTooltipControl>
}

const heightFieldSchema = z.object({ tsukumo: z.object({ height: z.number() }) })

const labelsFieldSchema = z.object({ data: z.object({ labels: z.array(z.unknown()) }) })

const CHART_LABEL = "図"

const CHART_HINT = "左右の矢印キー・Home・End で項目の値を読み、Esc で閉じる"

/** 紙に出す明るい側の画の密度。紙で字がにじまないよう、画面の密度に依らず2倍で描く。 */
const PRINT_IMAGE_PIXEL_RATIO = 2

/** 番号つきの題の包みの中では、外から内の題の行の字を名前にする。包みの外では「図」。 */
export function ChartBlock(props: ChartBlockProps): ReactElement {
  const caption = useFigureCaption()
  const hintId = useId()
  const [failed, setFailed] = useState(false)
  // 項目の移動で ChartBlock 全体を再描画しないよう、今の項目は ref に、読み上げの文は `ChartAnnouncer` の中に持つ。
  const activeIndexRef = useRef<number>(undefined)
  const announceRef = useRef<(text: string) => void>(null)
  const controlRef = useRef<ChartTooltipControl>(undefined)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** この部品が最後に画面へ描いた中身。まだ描いていなければ undefined。 */
  const lastDrawnSpecRef = useRef<string>(undefined)
  const blockRef = useRef<HTMLDivElement>(null)
  const printImageRef = useRef<HTMLImageElement>(null)
  const { ref: seenRef, seen } = useSeenOnce<HTMLCanvasElement>()

  const show = (index: number) => {
    activeIndexRef.current = index
    controlRef.current?.show(index)
  }
  const hide = () => {
    activeIndexRef.current = undefined
    controlRef.current?.hide()
  }
  useImperativeHandle(props.controlRef, () => ({ show, hide }))

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = nextChartItem(event.key, labelCountOf(props.spec), activeIndexRef.current)
    if (move.kind === "show") {
      event.preventDefault()
      show(move.index)
    } else if (move.kind === "hide") {
      event.preventDefault()
      hide()
    }
  }

  // canvas の ref の中では作らない。ref は再描画のたびに呼び直され、中身が同じでも図が作り直される
  useExternalSync(() => {
    const canvas = canvasRef.current
    if (canvas === null || !seen) {
      return
    }
    return onScreenMedia(() => {
      let cancelled = false
      let chart: { readonly destroy: () => void } | undefined
      loadChart()
        .then(() => {
          if (cancelled) {
            return
          }

          themeChart(canvas)
          // 描いたことのある中身は、確定版への入れ替わりでも、`<Activity>` に隠れて戻ったときでも動かさない。
          // 付いたあとに中身が変わったとき（つまみの操作）は、前に描いた中身へ戻るときも動かす
          const lastSpec = lastDrawnSpecRef.current
          const changed = lastSpec !== undefined && lastSpec !== props.spec
          const redrawn = !changed && hasDrawnChart(props.spec)
          const created = new Chart(
            canvas,
            screenConfig(JSON.parse(props.spec), prefersReducedMotionNow() || redrawn),
          )
          lastDrawnSpecRef.current = props.spec
          rememberDrawnChart(props.spec)
          chart = created
          controlRef.current = tooltipControlOf(created, (text) => announceRef.current?.(text))
          const block = blockRef.current
          const image = printImageRef.current
          if (block !== null && image !== null) {
            holdPrintImage(block, image, props.spec)
          }
        })
        .catch(() => {
          // 読み込み・描画の失敗はグラフの代わりに失敗の表示にする
          if (!cancelled) {
            setFailed(true)
          }
        })
      // 紙の画は外さない（印刷のあいだに作り直しになっても、描き直すまで前の画を紙に出す）
      return () => {
        cancelled = true
        controlRef.current = undefined
        chart?.destroy()
      }
    })
  }, [props.spec, seen])

  return (
    <div
      ref={blockRef}
      className={clsx("chart-block", styles["chart-block"])}
      style={{ height: heightOf(props.spec) }}
      data-chart-failed={failed ? "yes" : undefined}
      tabIndex={0}
      role="group"
      aria-label={caption.kind === "none" ? CHART_LABEL : undefined}
      aria-labelledby={caption.kind === "captioned" ? caption.captionIds.join(" ") : undefined}
      aria-describedby={hintId}
      onKeyDown={onKeyDown}
      onBlur={hide}
      {...reportExportMark.chart(props.spec)}
    >
      <canvas ref={mergeRefs(seenRef, canvasRef)} data-pending={seen ? undefined : "unseen"} />
      {/* 題つきの図の `img { display: block }` が hidden に勝つので、画面では style で消す。紙の規則は !important で出す */}
      <img
        ref={printImageRef}
        hidden
        alt=""
        style={{ display: "none" }}
        {...printMark.chartImage}
      />
      <span id={hintId} hidden>
        {CHART_HINT}
      </span>
      <ChartAnnouncer announceRef={announceRef} />
    </div>
  )
}

function ChartAnnouncer(props: {
  readonly announceRef: Ref<(text: string) => void>
}): ReactElement {
  const [text, setText] = useState("")
  useImperativeHandle(props.announceRef, () => setText)
  return (
    <VisuallyHidden element="div" role="status" aria-live="polite" aria-atomic="true">
      {text}
    </VisuallyHidden>
  )
}

/**
 * 紙に出す明るい側の画を描いて img に差す。入れ物の大きさが 0（閉じた畳みの中で描いた）なら画を外し、紙は注の1行になる。
 * 画面の Chart を作った同じ同期の区間で呼ぶ（描き終えると既定値は入れ物のトークンで入れ直される）。
 */
function holdPrintImage(block: HTMLDivElement, image: HTMLImageElement, spec: string): void {
  const { width, height } = block.getBoundingClientRect()
  if (width === 0 || height === 0) {
    image.removeAttribute("src")
    return
  }
  const config: unknown = JSON.parse(spec)
  const painted = paintChartImage(block, config, {
    width,
    height,
    light: true,
    devicePixelRatio: PRINT_IMAGE_PIXEL_RATIO,
  })
  image.src = painted.source
  image.width = painted.width
  image.height = painted.height
}

function labelCountOf(spec: string): number {
  return parseJsonWith(labelsFieldSchema, spec)?.data.labels.length ?? 0
}

function heightOf(spec: string): number | undefined {
  return parseJsonWith(heightFieldSchema, spec)?.tsukumo.height
}
