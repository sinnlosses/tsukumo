import { smallestSvgFontPx } from "./figure-shrunk.ts"
import { isReadableTextPx, pickMeasure } from "./mermaid-figure-measure.ts"
import styles from "./report-notation.module.css"

const FIGURE_WIDTH_PROPERTY = "--figure-width"

/** mermaid の SVG の文字は、自然な大きさで 16px。 */
const SVG_TEXT_PX = 16

/**
 * 差した SVG を、字が下限以上になる最も狭い幅の段に置く。どの段でも下回れば置かずに false を返す。
 * 段は `data-measure` に当てて、描画後の幅と `viewBox` の幅から縮尺を測る（高さの上限による縮みも含む）。
 * 寸法を持たない描画（まだ配置されていない・`viewBox` が無い）は測れないので、足りるものとして扱う。
 * 前後の部品の側の図は側の幅に収めるので、段を当てない。
 */
export function placeInMeasure(node: HTMLPreElement): boolean {
  if (node.closest(`.${styles["report-compare-figure-side"] ?? ""}`) !== null) {
    return true
  }
  releaseFigureWidth(node)
  const measure = pickMeasure((candidate) => {
    node.dataset["measure"] = candidate
    return diagramTextPx(node)
  })
  if (measure === undefined) {
    return false
  }
  node.dataset["measure"] = measure
  holdFigureWidth(node)
  return true
}

/**
 * どの段でも字が下限を下回る図を、最も広い段（full）に縦横比のまま幅と高さの上限へ収めて置く。
 * 字は読めない大きさに縮むので、拡大の印を出す印（`data-figure-shrunk`）を付ける。
 */
export function shrinkToFull(node: HTMLPreElement): void {
  node.dataset["measure"] = "full"
  holdFigureWidth(node)
  node.dataset["figureShrunk"] = ""
}

/**
 * `frame` の中の描き終えた図を、いちばん縮む図の縮尺にそろえる。そろえた字が下限を下回れば mermaid の図の全部に拡大の印を付ける。
 * 帯の図の拡大の印は `ZoomableSvgFigure` が付けるので、ここでは付け外ししない。
 * 呼ぶたびに幅の指定を外して測り直すので、見せる側が減れば残りの図は大きく戻る。
 */
export function fitCompareDiagrams(frame: HTMLElement): void {
  const diagrams = compareDiagramsOf(frame)
  for (const { svg } of diagrams) {
    svg.style.removeProperty("width")
  }
  const { scale, textPx } = chooseStacking(frame, diagrams)
  // 図が無い・まだ配置されていない（畳んだ中など）は測れない。
  if (!Number.isFinite(scale)) {
    return
  }
  for (const { svg, pre } of diagrams) {
    svg.style.setProperty("width", `min(100%, ${naturalSizeOf(svg)[0] * scale}px)`)
    if (pre === undefined) {
      continue
    }
    if (isReadableTextPx(textPx)) {
      delete pre.dataset["figureShrunk"]
    } else {
      pre.dataset["figureShrunk"] = ""
    }
  }
}

export function diagramTextPx(node: HTMLPreElement): number {
  return SVG_TEXT_PX * scaleOf(node.querySelector("svg"))
}

/** 前後の枠の中の図1枚。`fontPx` は最も小さい字の自然な大きさで、`pre` は mermaid の図だけが持つ。 */
type CompareDiagram = {
  readonly svg: SVGSVGElement
  readonly fontPx: number
  readonly pre?: HTMLPreElement
}

function compareDiagramsOf(frame: HTMLElement): readonly CompareDiagram[] {
  const mermaid = [
    ...frame.querySelectorAll<HTMLPreElement>("pre.mermaid-figure[data-processed]"),
  ].flatMap((pre): CompareDiagram[] => {
    const svg = pre.querySelector("svg")
    return svg === null ? [] : [{ svg, fontPx: SVG_TEXT_PX, pre }]
  })
  const folded = [...frame.querySelectorAll<SVGSVGElement>("svg[data-graph]")].map(
    (svg): CompareDiagram => ({ svg, fontPx: smallestSvgFontPx(svg) }),
  )
  return [...mermaid, ...folded]
}

/**
 * 描いた大きさの、自然な大きさに対する縮尺。測れなければ `Infinity`。
 * 箱の縦横比が `viewBox` と違うとき、絵は箱に収まる大きい側で縮む（高さの上限で幅が縦横比に従わないときがある）ので、幅と高さの小さいほうで測る。
 */
function scaleOf(svg: SVGSVGElement | null): number {
  const box = svg?.getBoundingClientRect()
  const [naturalWidth, naturalHeight] = naturalSizeOf(svg)
  return box !== undefined && naturalWidth > 0 && box.width > 0 && box.height > 0
    ? Math.min(box.width / naturalWidth, box.height / naturalHeight)
    : Infinity
}

/** 並べた図の、いちばん縮む縮尺と、その縮尺にそろえたときの最も小さい字。 */
function arrangedSizeOf(diagrams: readonly CompareDiagram[]): {
  readonly scale: number
  readonly textPx: number
} {
  const scale = Math.min(...diagrams.map(({ svg }) => scaleOf(svg)))
  return { scale, textPx: Math.min(...diagrams.map(({ fontPx }) => fontPx)) * scale }
}

/**
 * 横に並べると字が下限を下回る前後は、縦に積んで字が大きくなるときだけ積む（`data-stacked`）。戻り値は選んだ並びの寸法。
 */
function chooseStacking(
  frame: HTMLElement,
  diagrams: readonly CompareDiagram[],
): ReturnType<typeof arrangedSizeOf> {
  delete frame.dataset["stacked"]
  const sideBySide = arrangedSizeOf(diagrams)
  if (
    isReadableTextPx(sideBySide.textPx) ||
    frame.classList.contains(styles["report-compare-versus"] ?? "")
  ) {
    return sideBySide
  }
  frame.dataset["stacked"] = ""
  const stacked = arrangedSizeOf(diagrams)
  if (stacked.textPx > sideBySide.textPx) {
    return stacked
  }
  delete frame.dataset["stacked"]
  return sideBySide
}

/** 題と凡例が図の幅の中で中央に並ぶよう、`<pre>` を描いた図の幅に縮める（`svg` の幅は百分率で、包みが図の幅を知れない）。 */
function holdFigureWidth(node: HTMLPreElement): void {
  const width = node.querySelector("svg")?.getBoundingClientRect().width ?? 0
  if (width > 0) {
    setFigureWidth(node, width)
  }
}

function setFigureWidth(node: HTMLPreElement, width: number): void {
  node.style.setProperty(FIGURE_WIDTH_PROPERTY, `${width}px`)
  node.dataset["figureFit"] = ""
}

/** 段を測り直す間は、図の幅を持たせず段の幅に戻す。 */
function releaseFigureWidth(node: HTMLPreElement): void {
  node.style.removeProperty(FIGURE_WIDTH_PROPERTY)
  delete node.dataset["figureFit"]
  delete node.dataset["figureShrunk"]
}

/** `viewBox="x y 幅 高さ"` の幅と高さ。読めなければ 0。 */
function naturalSizeOf(svg: SVGSVGElement | null): readonly [number, number] {
  const [width, height] = (svg?.getAttribute("viewBox") ?? "").split(/\s+/).slice(2).map(Number)
  return [
    width !== undefined && width > 0 ? width : 0,
    height !== undefined && height > 0 ? height : 0,
  ]
}
