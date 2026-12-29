// 両側が画像の前後の部品（並べる・切り替え・重ねる）。画像の側は、札になったことと読めた画像を `CompareSwapContext` へ知らせる。

import {
  createContext,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"

import type { ImageRegion } from "../../../../shared/report/report-image.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { Slider } from "../../../components/ui/slider/slider.tsx"
import { useTabStopGroup } from "../../../domain/use-tab-stop-group.ts"
import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"
import type { ChangedRegion } from "../domain/changed-region.ts"
import {
  type NaturalSize,
  type NaturalSizes,
  stacksComparedImages,
} from "../domain/compare-stack.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { compareLoadedImages } from "./compare-loaded-image.ts"
import { type CompareView, loadCompareView, saveCompareView } from "./compare-view.ts"
import { CompareZoom, type CompareZoomImage, type CompareZoomSide, SIDES } from "./compare-zoom.tsx"
import { FigureCaptionScope, useCaptionedScope } from "./figure-caption.tsx"
import styles from "./report-notation.module.css"

export type SwapSide = CompareZoomSide

const OVERLAY_RATIO_TOLERANCE = 0.01

const OVERLAY_START_POSITION = 50

/**
 * 画像を押したときの拡大の先。`swap` は塊の前後の面（押した側と、戻すフォーカスの先を渡す）、`own` は画像ごとの拡大。
 */
type ImageZoomTarget =
  | { readonly kind: "own" }
  | {
      readonly kind: "swap"
      readonly open: (side: SwapSide, opener?: HTMLElement) => void
    }

/**
 * 前後の画像の部品の中の画像が、札に替わったことと、読めた画像の `src`・`alt` を塊へ知らせる口と、押したときの拡大の先。
 * 画像がどちらの側かは {@link SwapSideContext} が言い、無ければ `alt` の先頭の字（前の画面・後の画面）で決める。塊の外では何もせず、拡大は画像ごと。
 */
type CompareSwapContextValue = {
  readonly reportMissing: (side: SwapSide) => void
  readonly missingSides: readonly SwapSide[]
  readonly reportImage: (thumb: CompareZoomImage) => void
  readonly reportSize: (side: SwapSide, size: NaturalSize) => void
  readonly reportLoaded: (side: SwapSide, element: HTMLImageElement, hasRegion: boolean) => void
  /** 書き手が `region` を渡さなかった対を、tsukumo が画素で比べた結果。「後」の側が枠にする。 */
  readonly detected: ChangedRegion
  readonly zoom: ImageZoomTarget
}

export const CompareSwapContext = createContext<CompareSwapContextValue>({
  reportMissing: () => undefined,
  missingSides: [],
  reportImage: () => undefined,
  reportSize: () => undefined,
  reportLoaded: () => undefined,
  detected: { kind: "none" },
  zoom: { kind: "own" },
})

type LoadedImage = { readonly element: HTMLImageElement; readonly hasRegion: boolean }

type SwapZoom = {
  readonly side: SwapSide
  readonly caption: { readonly number: string; readonly text: string }
}

/** 見比べの包みの中の画像がどちらの側か。`by-alt` は包みの側が言わない画像で、`alt` から決める。 */
export const SwapSideContext = createContext<SwapSide | "by-alt">("by-alt")

/** 両側が画像の見比べの包みの設定。`labels` は見本と拡大の面の札、`overlay` は「重ねる」を出すか。 */
export type SwapSettings = {
  readonly labels: Readonly<Record<SwapSide, string>>
  readonly overlay: boolean
  /** 両側に `region` が無いとき、画素を比べて変わった範囲を「後」の側に囲むか。 */
  readonly markChange: boolean
  /** 紙の見せ方が「後だけ」「前だけ」のとき、選んだ側の1枚だけを出す（見せ方の組・つまみ・見本は出さない）。 */
  readonly pairView: "side" | "after" | "before"
  /** 紙の見せ方の切り替えが付いた紙の中の対か。真のとき群は「切り替え」「重ねる」だけで、「並べる」は紙の切り替えが担う。 */
  readonly paperSwitch: boolean
  /** 「並べる」で縦に積むかを決める前後の対が持つ、読み込み前に分かっている原寸。対等な2つは持たない（積まない）。 */
  readonly stackSizes?: NaturalSizes
}

const SWAP_VIEW_LABEL = {
  side: "並べる",
  switch: "切り替え",
  overlay: "重ねる",
} as const satisfies Record<CompareView, string>

const SWAP_VIEWS = ["side", "switch", "overlay"] as const satisfies readonly CompareView[]

type CompareSwapProps = {
  readonly className?: string
  readonly settings: SwapSettings
  /** 見せ方の組と同じ行の左に並べる子（紙の見せ方の切り替え）。 */
  readonly lead?: ReactNode
  readonly children: ReactNode
}

/**
 * 両側が画像の見比べの包み。題の行の右の組で「並べる」「切り替え」「重ねる」を選び、選び方を覚える。
 * 組は止まり場所の群で、Tab では押している口（無ければ先頭）に止まり、←→ はフォーカスだけを移す。
 * 切り替えでは大きな1枚（左か右）と両側の見本が並び、見本か、大きな1枚にフォーカスがあるときの Space で入れかわる。
 * 重ねるでは左の上に右を重ね、つまみ（スライダー）の位置から右だけ右の側を見せる。`overlay` が真で、両側の縦横比が揃う（差が 1% 以内）ときだけ選べる。
 * 画像が一枚でも札になったら押しボタンも見本も出さず、並べる形に落とす。
 */
export function CompareSwap(props: CompareSwapProps): ReactElement {
  const [chosen, setChosen] = useState<CompareView>(loadCompareView)
  const [shown, setShown] = useState<SwapSide>("before")
  const [missingSides, setMissingSides] = useState<readonly SwapSide[]>([])
  const missing = missingSides.length > 0
  const [thumbs, setThumbs] = useState<readonly CompareZoomImage[]>([])
  const [sizes, setSizes] = useState<Partial<Record<SwapSide, NaturalSize>>>({})
  const [position, setPosition] = useState(OVERLAY_START_POSITION)
  const [zoom, setZoom] = useState<SwapZoom | undefined>(undefined)
  const [detected, setDetected] = useState<ChangedRegion>({ kind: "none" })
  const loadedRef = useRef<Partial<Record<SwapSide, LoadedImage>>>({})
  const comparedRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | undefined>(undefined)
  const { captionId, caption } = useCaptionedScope()
  const overlayable = props.settings.overlay && !missing && sameRatio(sizes.before, sizes.after)
  const pairOnly = props.settings.pairView !== "side"
  const view = pairOnly || (chosen === "overlay" && !overlayable) ? "side" : chosen
  const switches = view === "switch" && !missing
  const [width, setWidth] = useState(0)
  const measureRef = useResizeObservedRef<HTMLDivElement>(
    (element) => {
      rootRef.current = element
      setWidth(element.clientWidth)
    },
    () => undefined,
  )
  const { stackSizes } = props.settings
  const stacked =
    stackSizes !== undefined &&
    !missing &&
    !pairOnly &&
    stacksComparedImages({ ...stackSizes, ...sizes }, width)
  const viewChoices = SWAP_VIEWS.filter(
    (choice) =>
      (choice !== "overlay" || overlayable) && (choice !== "side" || !props.settings.paperSwitch),
  )
  const viewIdPrefix = useId()
  const viewDomIdOf = (choice: CompareView): string => `${viewIdPrefix}-${choice}`
  const viewGroup = useTabStopGroup({
    keys: viewChoices.map(viewDomIdOf),
    chosen: viewDomIdOf(view),
    axis: "horizontal",
  })

  function openZoom(side: SwapSide, opener?: HTMLElement): void {
    openerRef.current = opener
    setZoom({ side, caption: readCaption(rootRef.current) })
  }

  function reportLoaded(side: SwapSide, element: HTMLImageElement, hasRegion: boolean): void {
    loadedRef.current[side] = { element, hasRegion }
    const { before, after } = loadedRef.current
    if (
      !props.settings.markChange ||
      comparedRef.current ||
      before === undefined ||
      after === undefined
    ) {
      return
    }
    comparedRef.current = true
    if (!before.hasRegion && !after.hasRegion) {
      setDetected(compareLoadedImages(before.element, after.element))
    }
  }

  function closeZoom(): void {
    flushSync(() => setZoom(undefined))
    openerRef.current?.focus()
  }

  function chooseView(next: CompareView): void {
    const target = props.settings.paperSwitch && next === view ? "side" : next
    setChosen(target)
    saveCompareView(target)
  }

  function toggleShown(event: KeyboardEvent<HTMLDivElement>): void {
    if (
      switches &&
      event.key === " " &&
      event.target instanceof Element &&
      event.target.closest(`.${styles["report-image-zoom"] ?? ""}`) !== null
    ) {
      event.preventDefault()
      setShown(shown === "before" ? "after" : "before")
    }
  }

  return (
    <CompareSwapContext
      value={{
        reportMissing: (side) =>
          setMissingSides((current) => (current.includes(side) ? current : [...current, side])),
        missingSides,
        reportImage: (thumb) => setThumbs((current) => withThumb(current, thumb)),
        reportSize: (side, size) => setSizes((current) => ({ ...current, [side]: size })),
        reportLoaded,
        detected: missing ? { kind: "none" } : detected,
        zoom: missing ? { kind: "own" } : { kind: "swap", open: openZoom },
      }}
    >
      <div
        ref={measureRef}
        className={props.className}
        role="figure"
        aria-labelledby={captionId}
        data-view={missing ? "side" : view}
        data-pair-view={pairOnly ? props.settings.pairView : undefined}
        data-shown={shown}
        data-stacked={stacked ? "" : undefined}
        style={{ "--overlay-position": `${String(position)}%` }}
        onKeyDown={toggleShown}
      >
        <div className={styles["report-compare-swap-tools"]} {...reportExportMark.drop}>
          {props.lead}
          {!missing && !pairOnly && (
            <div
              role="group"
              aria-label="見せ方"
              className={styles["report-compare-swap-views"]}
              onKeyDown={viewGroup.onKeyDown}
              onFocus={viewGroup.onFocus}
              onBlur={viewGroup.onBlur}
            >
              {viewChoices.map((choice) => (
                <Button
                  key={choice}
                  id={viewDomIdOf(choice)}
                  tabIndex={viewGroup.tabIndexOf(viewDomIdOf(choice))}
                  variant="ghost"
                  size="label"
                  pressed={view === choice ? "on" : "off"}
                  disabled={false}
                  disclosure={{ kind: "none" }}
                  className={styles["report-compare-swap-view"]}
                  onClick={() => chooseView(choice)}
                >
                  {SWAP_VIEW_LABEL[choice]}
                </Button>
              ))}
            </div>
          )}
        </div>
        <FigureCaptionScope caption={caption}>{props.children}</FigureCaptionScope>
        {view === "overlay" && (
          <div className={styles["report-compare-swap-slider"]} {...reportExportMark.drop}>
            <Slider
              label="前後の境"
              labelVisibility="hidden"
              valueText="hidden"
              min={0}
              max={100}
              step={1}
              value={position}
              disabled={false}
              onChange={setPosition}
            />
          </div>
        )}
        {switches && (
          <div className={styles["report-compare-swap-thumbs"]} {...reportExportMark.drop}>
            {SIDES.map((side) => {
              const thumb = thumbs.find((candidate) => candidate.side === side)
              return (
                thumb !== undefined && (
                  <Button
                    key={side}
                    variant="secondary"
                    size="label"
                    pressed={shown === side ? "on" : "off"}
                    disabled={false}
                    disclosure={{ kind: "none" }}
                    className={styles["report-compare-swap-thumb"]}
                    onClick={() => setShown(side)}
                  >
                    <img src={thumb.src} alt="" />
                    <span>{props.settings.labels[side]}</span>
                  </Button>
                )
              )
            })}
          </div>
        )}
        {zoom !== undefined && thumbs.length > 0 && (
          <CompareZoom
            images={thumbs}
            start={zoom.side}
            labels={props.settings.labels}
            caption={zoom.caption}
            onClose={closeZoom}
          />
        )}
      </div>
    </CompareSwapContext>
  )
}

export function readCaption(root: HTMLElement | null): SwapZoom["caption"] {
  const read = (name: string): string => root?.querySelector(`.${name}`)?.textContent ?? ""
  const numberClass = styles["report-caption-number"]
  const textClass = styles["report-caption-text"]
  return {
    number: numberClass === undefined ? "" : read(numberClass),
    text: textClass === undefined ? "" : read(textClass),
  }
}

function sameRatio(a?: NaturalSize, b?: NaturalSize): boolean {
  if (a === undefined || b === undefined || a.height === 0 || b.height === 0) {
    return false
  }
  const ratioA = a.width / a.height
  const ratioB = b.width / b.height
  return Math.abs(ratioA - ratioB) / ratioB <= OVERLAY_RATIO_TOLERANCE
}

function withThumb(
  thumbs: readonly CompareZoomImage[],
  next: CompareZoomImage,
): readonly CompareZoomImage[] {
  const current = thumbs.find((thumb) => thumb.side === next.side)
  if (
    current?.src === next.src &&
    current.alt === next.alt &&
    sameRegion(current.region, next.region)
  ) {
    return thumbs
  }
  return [...thumbs.filter((thumb) => thumb.side !== next.side), next]
}

function sameRegion(a?: ImageRegion, b?: ImageRegion): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.left === b.left &&
      a.top === b.top &&
      a.width === b.width &&
      a.height === b.height)
  )
}
