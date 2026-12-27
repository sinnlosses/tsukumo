// レポートの ```mermaid フェンスの中身を図として描く。
// mermaid は tsukumo 自身のサーバから配り、図が現れたら手すきに `<script>` を読み込み、描くのはビューポートの少し手前に見えたときだけ。
//
// 1つのレポートに複数の図があっても、描くのは1つずつ（`drawing` の鎖）。
// 同じソースの図は描いた SVG を覚え、2回目以降は描かずに差し込む（失敗は覚えない）。
//
// 構文エラーのときはコードとエラー文を出す（mermaid のエラー図は出さない）。
// `render()` は失敗すると、文書に何も差さずに `MermaidError` で reject する（mermaid 13.0.0 の `dist/mermaid.min.js` で確認済み）。
// `initialize({ suppressErrorRendering: true })` は、`run()`・`mount()` がエラーの絵を差すのを止める。
// `mermaid.parse()` による事前判定は使わない。読み込み自体の失敗（スクリプトが読めない）も含めて1つの catch で受け止められるため（読み込み失敗は `loadVendorScript` が `Error(src)` を投げるので、エラー文はその URL になる）。

import clsx from "clsx"
import { useRef, useState, type ReactElement } from "react"
import { isObjectType } from "remeda"

import { vendorAssetPath } from "../../../../shared/view-server/vendor-asset.ts"
import { Text } from "../../../components/ui/text/text.tsx"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { useMountEffect } from "../../../hooks/use-mount-effect.ts"
import { errorMessage } from "../../../utils/error-message.ts"
import { mergeRefs } from "../../../utils/merge-ref.ts"
import { useSeenOnce } from "../hooks/use-seen-once.ts"
import { figureZoomTriggerProps, SvgZoom } from "./figure-zoom.tsx"
import styles from "./mermaid-block.module.css"
import { topDownSource } from "./mermaid-figure-measure.ts"
import { diagramTextPx, placeInMeasure, shrinkToFull } from "./mermaid-fit.ts"
import { mermaidFrameHeight } from "./mermaid-frame-height.ts"
import {
  type FigureTheme,
  forgetTokens,
  resolveFigureTheme,
  resolveTokens,
  writeTokenColors,
} from "./mermaid-theme.ts"
import { onScreenMedia } from "./screen-media.ts"
import { withoutExternalReferences } from "./svg-external-reference.ts"
import { loadVendorScript, preloadVendorScript } from "./vendor-script.ts"

const MERMAID_SRC = vendorAssetPath("mermaid.min.js")

/**
 * まだ描き終わっていない図の鎖。
 * `mermaid.run()` を同時に走らせると、一部の図が中身の無い SVG になる（11.15.0 で実測。1つのレポートに図を8つ置くと、毎回2〜3つが空で描かれ、落ちるものは実行のたびに変わった）。
 * mermaid はモジュール全体で1つの状態（`initialize` の設定と、描画中に使う一時の DOM）を持つので、ページ内の図は1つずつ順に描く。
 */
let drawing: Promise<unknown> = Promise.resolve()

/**
 * 描き終えた図。鍵は図のソース、値は SVG と、`render` に渡した id（SVG の中の id はすべてこれを頭に持つ）。
 * 色は mermaid が SVG に焼き込む。使う人が地や字の色を差し替えたら（`FigureTheme` が変わったら）`resolveAndSyncTheme` が空にする。
 */
const drawn = new Map<string, DrawnDiagram>()

type DrawnDiagram = {
  readonly svg: string
  readonly id: string
}

let drawnTheme: string | undefined
let initializedTheme: string | undefined
let nextId = 0

type MermaidBlockProps = {
  readonly code: string
  /** `Graph` の図。「広げる」のパネルでは、自然な大きさを越えてパネルの幅まで広げる（`data-graph-figure`）。 */
  readonly graph?: boolean
}

export function MermaidBlock(props: MermaidBlockProps): ReactElement {
  const nodeRef = useRef<HTMLPreElement>(null)
  const [error, setError] = useState<string | undefined>(undefined)
  const [zoomed, setZoomed] = useState<SVGSVGElement | undefined>(undefined)
  const { ref: seenRef, seen } = useSeenOnce<HTMLPreElement>()

  const { code } = props

  useMountEffect(() => {
    preloadVendorScript(MERMAID_SRC)
  })

  useExternalSync(() => {
    const themeNode = nodeRef.current
    if (!seen || themeNode === null) {
      return
    }
    return onScreenMedia(() => {
      let cancelled = false
      const theme = resolveAndSyncTheme(themeNode)
      const reportError = (reason: unknown): void => {
        if (!cancelled) {
          setError(mermaidErrorText(reason))
        }
      }
      const fit = (node: HTMLPreElement): Promise<void> =>
        fitTopDown({ node, code, themeNode, theme, isCancelled: () => cancelled })
      const hit = drawn.get(code)
      if (hit === undefined) {
        drawInTurn(async () => {
          await loadVendorScript(MERMAID_SRC)
          if (cancelled) {
            return
          }
          const again = drawn.get(code)
          const node = nodeRef.current
          if (again !== undefined) {
            if (node !== null && !insertDiagram(node, again)) {
              await fit(node)
            }
            return
          }
          const diagram = await renderAndRemember(code, themeNode, theme)
          if (cancelled || node === null) {
            return
          }
          if (!showRendered(node, diagram)) {
            await fit(node)
          }
        }).catch(reportError)
      } else {
        const node = nodeRef.current
        if (node !== null && !insertDiagram(node, hit)) {
          drawInTurn(() => fit(node)).catch(reportError)
        }
      }

      return () => {
        cancelled = true
      }
    })
  }, [code, seen])

  if (error !== undefined) {
    return (
      <div className="mermaid-broken">
        <pre>
          <code>{props.code}</code>
        </pre>
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["mermaid-error"]}
        >
          {error}
        </Text>
      </div>
    )
  }

  return (
    <>
      <pre
        ref={mergeRefs(nodeRef, seenRef)}
        // 素の `mermaid` は付けない。mermaid は読み込まれた時点で `.mermaid` を自動で描き、空の枠にエラー図を差す
        className={clsx("mermaid-figure", styles["figure-frame"])}
        data-pending={seen ? undefined : "unseen"}
        data-graph-figure={props.graph === true ? "" : undefined}
        style={{ [FRAME_HEIGHT_PROPERTY]: `${mermaidFrameHeight(props.code)}px` }}
        {...figureZoomTriggerProps(setZoomed)}
      />
      {zoomed !== undefined && <SvgZoom svg={zoomed} onClose={() => setZoomed(undefined)} />}
    </>
  )
}

const FRAME_HEIGHT_PROPERTY = "--frame-height"

function newDiagramId(): string {
  return `mermaid-block-${nextId++}`
}

/**
 * 図の見た目を解く。前と変わっていたら描いた図と対応表を空にし、解き直して対応表を作り直す
 * （空にしたあとに記録しないと、ノードの塗りなどのトークンが対応表から消える）。
 */
function resolveAndSyncTheme(node: HTMLElement): FigureTheme {
  let theme = resolveFigureTheme(node)
  const key = themeKey(theme)
  if (key !== drawnTheme) {
    drawn.clear()
    forgetTokens()
    drawnTheme = key
    theme = resolveFigureTheme(node)
  }
  return theme
}

function themeKey(theme: FigureTheme): string {
  return JSON.stringify([theme.variables, theme.sheet("")])
}

function initializeFor(themeVariables: FigureTheme["variables"]): void {
  const key = JSON.stringify(themeVariables)
  if (key === initializedTheme) {
    return
  }
  // 群の題を上辺の中央に置くと、群の外から中央のノードへ入る矢印が題の字を貫く
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    themeVariables,
    groupTitlePosition: "top-left",
    // 本文から「3 の呼び出し」と指せるように、`sequenceDiagram` の矢印に番号を振る
    sequence: { showSequenceNumbers: true },
    securityLevel: "strict",
    suppressErrorRendering: true,
  })
  initializedTheme = key
}

/**
 * 覚えた SVG を差し込む。同じ図が1画面に2つ並んでも、SVG の id と `<style>` の範囲が重ならないよう、id は毎回新しく付ける。
 */
function insertDiagram(node: HTMLPreElement, diagram: DrawnDiagram): boolean {
  node.innerHTML = diagram.svg.replaceAll(diagram.id, newDiagramId())
  node.dataset["processed"] = "true"
  writeTokenColors(node)
  return placeInMeasure(node)
}

/** 図を描き、外を指す参照を外して見た目の `<style>` を差した SVG を覚えて返す。画面も書き出しの写しも、この控えの SVG しか差さない。 */
async function renderAndRemember(
  source: string,
  themeNode: HTMLElement,
  theme: FigureTheme,
): Promise<DrawnDiagram> {
  initializeFor(theme.variables)
  const id = newDiagramId()
  const rendered = await mermaid.render(id, resolveTokens(source, themeNode))
  const diagram = { svg: withSheet(withoutExternalReferences(rendered.svg), theme.sheet(id)), id }
  drawn.set(source, diagram)
  return diagram
}

function withSheet(svg: string, sheet: string): string {
  const template = document.createElement("template")
  template.innerHTML = svg
  const style = document.createElementNS(SVG_NAMESPACE, "style")
  style.textContent = sheet
  template.content.querySelector("svg")?.append(style)
  return template.innerHTML
}

const SVG_NAMESPACE = "http://www.w3.org/2000/svg"

/** 描いたばかりの SVG を差し、段に置けたかを返す。 */
function showRendered(node: HTMLPreElement, diagram: DrawnDiagram): boolean {
  node.innerHTML = diagram.svg
  node.dataset["processed"] = "true"
  writeTokenColors(node)
  return placeInMeasure(node)
}

type TopDownFit = {
  readonly node: HTMLPreElement
  readonly code: string
  readonly themeNode: HTMLElement
  readonly theme: FigureTheme
  readonly isCancelled: () => boolean
}

/**
 * どの段でも下回った図を、TD に置き換えたソースで描き直して段に置く（TD の SVG は置き換えたソースを鍵に覚える）。
 * TD にできない図と、TD でも下回る図は、最も広い段に縮めて置く（拡大の印が付く）。
 * TD でも下回るときは、元の向きと TD のうち縮めた字が大きい側を置く（横に並ぶノードの多い図は TD のほうが小さくなる）。
 * 初めて描くときも覚えた SVG を差すときも、同じソースと幅なら同じ形になる。
 */
async function fitTopDown(fit: TopDownFit): Promise<void> {
  const { node, code, themeNode, theme, isCancelled } = fit
  const topDown = topDownSource(code)
  if (topDown === undefined) {
    if (!isCancelled()) {
      shrinkToFull(node)
    }
    return
  }
  await loadVendorScript(MERMAID_SRC)
  const turned = drawn.get(topDown) ?? (await renderAndRemember(topDown, themeNode, theme))
  if (isCancelled() || insertDiagram(node, turned)) {
    return
  }
  shrinkToFull(node)
  const original = drawn.get(code)
  if (original === undefined) {
    return
  }
  const turnedTextPx = diagramTextPx(node)
  insertDiagram(node, original)
  shrinkToFull(node)
  if (diagramTextPx(node) < turnedTextPx) {
    insertDiagram(node, turned)
    shrinkToFull(node)
  }
}

/**
 * 図を1つ、前の図が描き終わってから描く。
 * 鎖は失敗で切らない（1つの図の構文エラーで、同じレポートの後続の図まで描かれなくなるのを避ける）。
 * 呼び出し側へは元の Promise を返すので、失敗したその図だけがエラー表示に切り替わる。
 */
function drawInTurn(draw: () => Promise<void>): Promise<unknown> {
  const turn = drawing.then(draw)
  // 失敗は呼び出し側へ返す `turn` が伝える。鎖は切らない
  drawing = turn.catch(() => undefined)
  return turn
}

/**
 * mermaid が投げる例外からエラー文を取り出す。
 * 構文エラーは `.str` に人が読める文面を持つが `Error` のインスタンスとは限らない（mermaid 自身の `handleError` も `"str" in error` で振り分けている）。
 * どちらでもなければ `Error#message` を使い、それも無ければ文字列化する。
 */
function mermaidErrorText(reason: unknown): string {
  if (isObjectType(reason) && "str" in reason) {
    const { str } = reason
    if (typeof str === "string") {
      return str
    }
  }
  return errorMessage(reason)
}
