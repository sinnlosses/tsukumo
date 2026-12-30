// 拡大の面の画像（と PNG）へ、ページの図の下の凡例を SVG の要素で描き足す。
// 凡例は図の `<svg>` の外の HTML にあるので、項目の字・色・字の大きさ・間隔は画面の要素から読む。
// HTML を `foreignObject` で埋めないのは、WebKit がそれを描いた canvas の書き出しを拒むため。

/** 凡例の要素が自分を名乗る属性。部品の props に広げて付ける。 */
export const figureLegendMark = {
  /** 凡例の入れ物。図（拡大を開く要素。`frame` の中の図なら `frame`）の直後の兄弟に置き、子を項目、項目の最初の子を見本にする。 */
  legend: { "data-figure-legend": "" },
  /** 中の図が1つの凡例を共有する枠。 */
  frame: { "data-figure-legend-frame": "" },
  /** 線の見本。色は見本の `--graph-legend-color`、`dash` は図の線の `stroke-dasharray`。 */
  line: (dash?: string) => ({
    "data-figure-legend-mark": "line",
    "data-figure-legend-dash": dash,
  }),
  /** 形の見本。`rect` は中の `<svg>` の `rect` の地と枠を写す。 */
  shape: (shape: "round" | "box" | "decision" | "hexagon" | "rect") => ({
    "data-figure-legend-mark": shape,
  }),
} as const

type Size = { readonly width: number; readonly height: number }

type Entry = {
  readonly mark: Element
  readonly label: string
  readonly textStyle: string
  readonly markWidth: number
  readonly gap: number
  readonly width: number
  readonly height: number
}

type Row = { readonly entries: readonly Entry[]; readonly width: number }

const SVG_NAMESPACE = "http://www.w3.org/2000/svg"

/** 画面の値が読めないときの寸法（px）。 */
const FALLBACK_FONT_SIZE = 12
const FALLBACK_ITEM_GAP = 4
const FALLBACK_COLUMN_GAP = 16
const FALLBACK_ROW_GAP = 4
const FALLBACK_MARGIN = 4

const PADDING_BOTTOM = 8

/** 細い図でも凡例を項目ごとの縦積みにしないための、行の幅の下限。 */
const MIN_ROW_WIDTH = 320

/**
 * `figure` に凡例があれば、`copy`（図の複製。寸法は `size`）の下に凡例を足した `<svg>` を返す。
 * 無ければ `copy` をそのまま返す。
 */
export function withFigureLegend(figure: SVGSVGElement, copy: Element, size: Size): Element {
  const owner = figure.closest("[data-figure-legend-frame]") ?? figure.parentElement
  const legend = owner?.nextElementSibling
  if (legend === null || legend === undefined || !legend.matches("[data-figure-legend]")) {
    return copy
  }
  const context = document.createElement("canvas").getContext("2d")
  const entries = Array.from(legend.children).flatMap((item) => entryOf(item, context))
  if (entries.length === 0) {
    return copy
  }
  const style = getComputedStyle(legend)
  const columnGap = pixels(style.columnGap, FALLBACK_COLUMN_GAP)
  const rowGap = pixels(style.rowGap, FALLBACK_ROW_GAP)
  const marginTop = pixels(style.marginTop, FALLBACK_MARGIN)
  const widest = Math.max(...entries.map((entry) => entry.width))
  const oneLine = rowWidth(entries, columnGap)
  const width = Math.max(size.width, widest, Math.min(oneLine, MIN_ROW_WIDTH))
  const rows = rowsOf(entries, width, columnGap)
  const rowHeight = Math.max(...entries.map((entry) => entry.height))
  const height =
    size.height + marginTop + rows.length * rowHeight + (rows.length - 1) * rowGap + PADDING_BOTTOM

  const root = element("svg", { width, height, viewBox: `0 0 ${width} ${height}` })
  copy.setAttribute("x", String((width - size.width) / 2))
  copy.setAttribute("y", "0")
  root.append(copy)
  rows.forEach((row, rowIndex) => {
    const middle = size.height + marginTop + rowIndex * (rowHeight + rowGap) + rowHeight / 2
    // ページの凡例は図の下の中央に寄る。
    let x = (width - row.width) / 2
    for (const entry of row.entries) {
      root.append(markOf(entry, x, middle), labelOf(entry, x, middle))
      x += entry.width + columnGap
    }
  })
  return root
}

/** ページの項目は狭い幅で字が折り返すので、幅と高さは画面の箱でなく、画像に描く1行の字から取る。 */
function entryOf(item: Element, context: CanvasRenderingContext2D | null): readonly Entry[] {
  const mark = item.firstElementChild
  if (mark === null) {
    return []
  }
  const style = getComputedStyle(item)
  const label = item.textContent.trim()
  const fontSize = pixels(style.fontSize, FALLBACK_FONT_SIZE)
  const gap = pixels(style.columnGap, FALLBACK_ITEM_GAP)
  const markWidth = markWidthOf(mark.getAttribute("data-figure-legend-mark"))
  if (context !== null) {
    context.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`
  }
  // canvas が無いときは、全角の字の幅（字の大きさと同じ）で多めに見積もる。
  const textWidth = context?.measureText(label).width ?? label.length * fontSize
  return [
    {
      mark,
      label,
      textStyle: declarations([
        ["fill", style.color],
        ["font-family", style.fontFamily],
        ["font-size", `${fontSize}px`],
        ["font-weight", style.fontWeight],
      ]),
      markWidth,
      gap,
      width: markWidth + gap + textWidth,
      height: fontSize * 1.5,
    },
  ]
}

/** 見本の幅（px）。`report-notation-legend.css` の見本の寸法（rem は 16px）と `svg` の凡例の見本の幅。 */
function markWidthOf(kind: string | null): number {
  if (kind === "decision") {
    return 12
  }
  return kind === "rect" ? 16 : 20
}

function rowWidth(entries: readonly Entry[], columnGap: number): number {
  return entries.reduce((sum, entry) => sum + entry.width, columnGap * (entries.length - 1))
}

function rowsOf(entries: readonly Entry[], limit: number, columnGap: number): readonly Row[] {
  return entries.reduce<readonly Row[]>((rows, entry) => {
    const last = rows.at(-1)
    if (last !== undefined && last.width + columnGap + entry.width <= limit) {
      const joined = {
        entries: [...last.entries, entry],
        width: last.width + columnGap + entry.width,
      }
      return [...rows.slice(0, -1), joined]
    }
    return [...rows, { entries: [entry], width: entry.width }]
  }, [])
}

/** 見本1つを、左端 `x`・上下の中心 `middle` に描く。 */
function markOf(entry: Entry, x: number, middle: number): Element {
  const { mark, markWidth } = entry
  const style = getComputedStyle(mark)
  const center = x + markWidth / 2
  switch (mark.getAttribute("data-figure-legend-mark")) {
    case "line": {
      const dash = mark.getAttribute("data-figure-legend-dash")
      return element("line", {
        x1: x,
        y1: middle,
        x2: x + markWidth,
        y2: middle,
        style: declarations([
          ["stroke", style.getPropertyValue("--graph-legend-color").trim()],
          ["stroke-width", "3px"],
          ["stroke-dasharray", dash ?? ""],
        ]),
      })
    }
    case "decision":
      // 画面は 12px の正方形を 0.9 倍して 45 度回すので、対角線の半分は 7.6px。
      return element("polygon", {
        points: `${center},${middle - 7.6} ${center + 7.6},${middle} ${center},${middle + 7.6} ${center - 7.6},${middle}`,
        style: outline(style.borderTopColor),
      })
    case "hexagon":
      return element("polygon", {
        points: [
          [4, 0.5],
          [16, 0.5],
          [19.5, 6],
          [16, 11.5],
          [4, 11.5],
          [0.5, 6],
        ]
          .map(([px = 0, py = 0]) => `${x + px},${middle - 6 + py}`)
          .join(" "),
        style: outline(style.stroke),
      })
    case "rect": {
      const source = mark.querySelector("rect")
      const painted = source === null ? style : getComputedStyle(source)
      return element("rect", {
        x: x + 1,
        y: middle - 5,
        width: 14,
        height: 10,
        rx: 2,
        style: declarations([
          ["fill", painted.fill],
          ["stroke", painted.stroke],
          ["stroke-width", painted.strokeWidth],
        ]),
      })
    }
    default:
      return element("rect", {
        x: x + 0.5,
        y: middle - 5.5,
        width: markWidth - 1,
        height: 11,
        rx:
          mark.getAttribute("data-figure-legend-mark") === "round"
            ? 5.5
            : pixels(style.borderTopLeftRadius, 4),
        style: outline(style.borderTopColor),
      })
  }
}

function labelOf(entry: Entry, x: number, middle: number): Element {
  const text = element("text", {
    x: x + entry.markWidth + entry.gap,
    y: middle,
    dy: "0.35em",
    style: entry.textStyle,
  })
  text.textContent = entry.label
  return text
}

function outline(color: string): string {
  return declarations([
    ["fill", "none"],
    ["stroke", color],
    ["stroke-width", "1px"],
  ])
}

function declarations(entries: readonly (readonly [string, string])[]): string {
  return entries
    .filter(([, value]) => value !== "")
    .map(([property, value]) => `${property}:${value}`)
    .join(";")
}

function element(name: string, attributes: Readonly<Record<string, string | number>>): Element {
  const created = document.createElementNS(SVG_NAMESPACE, name)
  for (const [key, value] of Object.entries(attributes)) {
    created.setAttribute(key, String(value))
  }
  return created
}

function pixels(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
