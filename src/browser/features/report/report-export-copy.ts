// 最終レポートの根の要素から、HTML の書き出しに使う写しを作る。
// 根を複製してから書き換えるので、画面のレポートの DOM は変えない。
// 落とす・止める・字にする・開く要素は、部品が描くときに付けた `reportExportMark` の印だけで見分け、ここは部品の形を知らない。
// 残った押しボタンだけは、印によらず一律に字の入れ物にする。

import { PRINT_MARKED } from "./print-mark.ts"
import { reportExportCss } from "./report-export-css.ts"
import { withReportExportStatic } from "./report-export-static.ts"

const MARK = "data-report-export"
const MARK_VALUE = "data-report-export-value"
const ZOOM_MARK = "data-report-export-zoom"
/** Astryx の `Theme` が付ける属性。`astryx theme build` の CSS は、これを `@scope` の根にする。 */
const THEME_ATTRIBUTE = "data-astryx-theme"

/** 部品が写しでの扱いを宣言する印。要素の props に広げて付ける。 */
export const reportExportMark = {
  /** 画面の操作だけの要素。写しから落とす。 */
  drop: { [MARK]: "drop" },
  /** 外の部品（Astryx）が中に操作の口を描く入れ物。写しでは中の `button` と札（`role="tooltip"`）を落とす。 */
  controls: { [MARK]: "controls" },
  /** 押せるパス。写しでは押せない等幅の字にする。 */
  plain: { [MARK]: "plain" },
  /** ページ内へ移るリンク。写しでは同じ class の字の入れ物にする。 */
  text: { [MARK]: "text" },
  /** 操作で形が変わる部品。写しでは保存したときの値の1行（`text`）に替える。 */
  value: (text: string) => ({ [MARK]: "value", [MARK_VALUE]: text }),
  /** 用語の語の入れ物。写しでは語のあとに「注n」を足し、注（`note`）を末尾の用語の一覧へ開く。 */
  term: (note: string) => ({ [MARK]: "term", [MARK_VALUE]: note }),
  /** 末尾の用語の一覧の雛形。写しでは開いた語があれば表にして出し、無ければ外す。 */
  termList: { [MARK]: "term-list" },
  /** 中に Astryx の Collapsible（`aria-controls` を持つ見出しのボタンと開く側）を1つ持つ入れ物。写しでは JS なしで開閉できる `<details>` にする。 */
  fold: { [MARK]: "fold" },
  /**
   * 押すと拡大する図・画像。写しでは JS なしで開閉できる拡大（隠したチェックボックスと `<label>`）にする。
   * ほかの印と同じ要素に付けられるよう、別の属性で持つ。
   */
  zoom: { [ZOOM_MARK]: "" },
  /** Chart の入れ物。`spec` は描いた Chart.js の設定（JSON）。写しでは画面の canvas を使わず、`spec` から明暗の2枚の画にする。 */
  chart: (spec: string) => ({ [MARK]: "chart", [MARK_VALUE]: spec }),
  /** 枠などの見た目をテーマの規則から受ける部品の入れ物。テーマの規則は `THEME_ATTRIBUTE` を持つ要素の中にだけ当たるので、写しではこの入れ物に持たせる。 */
  themed: { [MARK]: "themed" },
} as const

/** 印を CSS で読む選択子。会話の画面の印刷が、紙の中で写しと同じ扱いをするのに使う。 */
export function reportExportMarkSelector(
  kind: "drop" | "controls" | "value" | "fold" | "chart",
): string {
  return `[${MARK}="${kind}"]`
}

/** `value` の印が保存したときの値の1行を持つ属性。 */
export const REPORT_EXPORT_VALUE_ATTRIBUTE = MARK_VALUE

/** 書き出し用に描いた Chart の画。 */
export type ExportChartImage = {
  readonly source: string
  readonly width: number
  readonly height: number
}

/** 1つの Chart を、書き出した文書の明るい環境・印刷用と暗い環境用に描いた2枚。 */
export type ExportChartImages = {
  readonly light: ExportChartImage
  readonly dark: ExportChartImage
}

const CHART_SELECTOR = `[${MARK}="chart"]`
const CHART_LIGHT_CLASS = "report-export-chart-light"
const CHART_DARK_CLASS = "report-export-chart-dark"

/** 根の中の Chart の入れ物と、描いた設定。出る順。 */
export function reportExportCharts(
  root: Element,
): readonly { readonly element: HTMLElement; readonly spec: string }[] {
  return [...root.querySelectorAll<HTMLElement>(CHART_SELECTOR)].map((element) => ({
    element,
    spec: element.getAttribute(MARK_VALUE) ?? "",
  }))
}

/** 写しの拡大の口の class。開いたときの見た目は書き出した文書の基礎の CSS（`REPORT_EXPORT_STYLE`）が持つ。 */
const ZOOM_TOGGLE_CLASS = "report-export-zoom-toggle"
const ZOOM_CLASS = "report-export-zoom"
const ZOOM_LABEL = "拡大して見る（もう一度押すと閉じる）"

/**
 * 根の要素の写し（画面の操作を落とし動く部品を止めた形の HTML）と、写しに当たる CSS。
 * `charts` は Chart の入れ物（画面の要素）ごとに書き出し用に描いた画。無い Chart は画面の canvas の画を使う。
 */
export function reportExport(
  root: Element,
  charts: ReadonlyMap<Element, ExportChartImages> = new Map(),
): { readonly html: string; readonly css: string } {
  // CSS も全部を描いているあいだに集める。畳んだ行にだけある要素の規則が当たるようにする
  return withReportExportStatic(() => {
    const copy = reportExportCopy(root, charts)
    return { html: copy.outerHTML, css: reportExportCss(copy, root.ownerDocument) }
  })
}

/** 根の要素の写し。印を読み替えたあとの要素で、文書には繋がっていない。 */
function reportExportCopy(root: Element, charts: ReadonlyMap<Element, ExportChartImages>): Element {
  const copy = root.cloneNode(true)
  if (!(copy instanceof Element)) {
    throw new Error("レポートの根の複製が要素にならなかった")
  }
  // 紙だけの要素（Chart の明るい画など）は書き出した文書に入れない。`drop` の印は紙でも落ちるので別の印で見分ける
  for (const printOnly of copy.querySelectorAll(PRINT_MARKED)) {
    printOnly.remove()
  }
  freezeCharts(root, copy, charts)
  freezeCanvases(root, copy)
  carryTheme(root, copy)
  for (const marked of copy.querySelectorAll(`[${MARK}]`)) {
    applyMark(marked)
  }
  dropDanglingDescribedBy(copy)
  openTermNotes(copy)
  for (const marked of copy.querySelectorAll(`[${MARK}="fold"]`)) {
    toDetails(marked)
  }
  copy.querySelectorAll(`[${ZOOM_MARK}]`).forEach(toZoom)
  stopControls(copy)
  return copy
}

/** 写しに残った押しボタンは押しても動かないので、字の入れ物にする。 */
function stopControls(copy: Element): void {
  for (const button of copy.querySelectorAll("button")) {
    spanOf(button)
  }
  for (const element of copy.querySelectorAll('[role="button"]')) {
    element.removeAttribute("role")
    element.removeAttribute("tabindex")
  }
}

/**
 * 画面で根を包むテーマの名前を、`themed` の印の入れ物に移す。
 * テーマは `THEME_ATTRIBUTE` を持つ要素の書体も決めるので、書き出した文書の書体のままにする。
 */
function carryTheme(root: Element, copy: Element): void {
  const theme = root.closest(`[${THEME_ATTRIBUTE}]`)?.getAttribute(THEME_ATTRIBUTE) ?? ""
  if (theme === "") {
    return
  }
  for (const marked of copy.querySelectorAll<HTMLElement>(`[${MARK}="themed"]`)) {
    marked.setAttribute(THEME_ATTRIBUTE, theme)
    marked.style.fontFamily = "inherit"
  }
}

/** 入れ物の中の Collapsible を、保存したときの開き方の `<details>` に替える。見出しと開く側の中身はそのまま移す。 */
function toDetails(marked: Element): void {
  marked.removeAttribute(MARK)
  const trigger = marked.querySelector("button[aria-controls]")
  const contentId = trigger?.getAttribute("aria-controls") ?? ""
  const content = [...marked.querySelectorAll("[id]")].find((element) => element.id === contentId)
  const root = trigger?.parentElement
  if (trigger === null || content === undefined || root === null || root === undefined) {
    return
  }
  const document = marked.ownerDocument
  const details = document.createElement("details")
  details.className = root.className
  if (trigger.getAttribute("aria-expanded") === "true") {
    details.setAttribute("open", "")
  }
  const summary = document.createElement("summary")
  summary.className = trigger.className
  summary.append(...trigger.childNodes)
  const body = document.createElement("div")
  body.append(...content.childNodes)
  details.append(summary, body)
  root.replaceWith(details)
}

/**
 * 図・画像を、押すと画面いっぱいに開き、もう一度押すと閉じる形にする。
 * 開閉の状態は直前に置く隠したチェックボックスが持ち、押す面は中に敷く `<label>`。
 * 押す口の要素は形（タグ・class）を保ったまま残し、集めた CSS の選択子が当たり続けるようにする。
 * ただし `button` は中の `<label>` の押下を奪うので、同じ class の字の入れ物に替える。
 */
function toZoom(marked: Element, index: number): void {
  const document = marked.ownerDocument
  const id = `report-export-zoom-${String(index + 1)}`
  marked.removeAttribute(ZOOM_MARK)
  const host = marked.closest("button")
  const trigger = host === null ? marked : spanOf(host)
  for (const attribute of ["role", "tabindex", "aria-label"]) {
    trigger.removeAttribute(attribute)
  }
  for (const button of trigger.querySelectorAll("button")) {
    spanOf(button)
  }
  const toggle = document.createElement("input")
  toggle.type = "checkbox"
  toggle.id = id
  toggle.className = ZOOM_TOGGLE_CLASS
  toggle.setAttribute("aria-label", ZOOM_LABEL)
  const label = document.createElement("label")
  label.htmlFor = id
  label.className = ZOOM_CLASS
  label.title = ZOOM_LABEL
  trigger.before(toggle)
  trigger.append(label)
}

/** 押せる要素を、同じ class・`style`・`data-*` と中身の `span` に替えて返す。テーマの規則は属性でも当たる。 */
function spanOf(pressable: Element): Element {
  const span = pressable.ownerDocument.createElement("span")
  for (const { name, value } of pressable.attributes) {
    if (name === "class" || name === "style" || name.startsWith("data-")) {
      span.setAttribute(name, value)
    }
  }
  span.append(...pressable.childNodes)
  pressable.replaceWith(span)
  return span
}

/** 落とした札を指していた `aria-describedby` を外す。 */
function dropDanglingDescribedBy(copy: Element): void {
  const present = new Set([...copy.querySelectorAll("[id]")].map((element) => element.id))
  for (const element of copy.querySelectorAll("[aria-describedby]")) {
    const ids = (element.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter((id) => id !== "")
    if (ids.some((id) => !present.has(id))) {
      element.removeAttribute("aria-describedby")
    }
  }
}

/** 用語の注を、本文の出る順に「注n」と振り、末尾の用語の一覧に開く。 */
function openTermNotes(copy: Element): void {
  const document = copy.ownerDocument
  const notes: { readonly label: string; readonly term: string; readonly note: string }[] = []
  for (const element of copy.querySelectorAll(`[${MARK}="term"]`)) {
    const label = `注${String(notes.length + 1)}`
    notes.push({
      label,
      term: element.textContent,
      note: element.getAttribute(MARK_VALUE) ?? "",
    })
    const sup = document.createElement("sup")
    sup.textContent = label
    element.append(sup)
    element.removeAttribute(MARK)
    element.removeAttribute(MARK_VALUE)
  }
  for (const list of copy.querySelectorAll(`[${MARK}="term-list"]`)) {
    if (notes.length === 0) {
      list.remove()
      continue
    }
    list.removeAttribute("hidden")
    list.removeAttribute(MARK)
    const dl = document.createElement("dl")
    for (const { label, term, note } of notes) {
      const dt = document.createElement("dt")
      dt.textContent = `${label} ${term}`
      const dd = document.createElement("dd")
      dd.textContent = note
      dl.append(dt, dd)
    }
    list.append(dl)
  }
}

/**
 * Chart の canvas を、書き出し用に描いた明暗2枚の `img` に替える。描けなかった Chart は画面の canvas の画にする。
 * 替えたあとの canvas は `freezeCanvases` の対象から外れる。
 */
function freezeCharts(
  root: Element,
  copy: Element,
  charts: ReadonlyMap<Element, ExportChartImages>,
): void {
  const originals = [...root.querySelectorAll(CHART_SELECTOR)]
  copy.querySelectorAll(CHART_SELECTOR).forEach((block, index) => {
    const canvas = block.querySelector("canvas")
    const original = originals[index]
    if (canvas === null || original === undefined) {
      return
    }
    const images = charts.get(original)
    if (images === undefined) {
      const screenCanvas = original.querySelector("canvas")
      if (screenCanvas !== null) {
        freezeCanvas(screenCanvas, canvas)
      }
      return
    }
    const alt = canvas.getAttribute("aria-label") ?? ""
    canvas.replaceWith(
      chartImage(canvas, images.light, CHART_LIGHT_CLASS, alt),
      chartImage(canvas, images.dark, CHART_DARK_CLASS, alt),
    )
  })
}

function chartImage(
  canvas: HTMLCanvasElement,
  { source, width, height }: ExportChartImage,
  className: string,
  alt: string,
): HTMLImageElement {
  const image = canvas.ownerDocument.createElement("img")
  image.src = source
  image.alt = alt
  image.className = `${canvas.className} ${className}`.trim()
  image.width = width
  image.height = height
  return image
}

/** 複製は canvas の描いた画素を持たないので、元の canvas の画を `img` にして差し替える。Chart の canvas は `freezeCharts` が扱う。 */
function freezeCanvases(root: Element, copy: Element): void {
  const originals = [...root.querySelectorAll("canvas")].filter(
    (canvas) => canvas.closest(CHART_SELECTOR) === null,
  )
  const copies = [...copy.querySelectorAll("canvas")]
  copies.forEach((canvas, index) => {
    const original = originals[index]
    if (original !== undefined) {
      freezeCanvas(original, canvas)
    }
  })
}

function freezeCanvas(original: HTMLCanvasElement, canvas: HTMLCanvasElement): void {
  try {
    const source = original.toDataURL("image/png")
    if (!source.startsWith("data:image/")) {
      return
    }
    const image = canvas.ownerDocument.createElement("img")
    image.src = source
    image.alt = canvas.getAttribute("aria-label") ?? ""
    image.className = canvas.className
    image.width = canvas.width
    image.height = canvas.height
    canvas.replaceWith(image)
  } catch {
    // 外から読んだ画を描いた canvas は書き出せないので、複製の canvas を残す
  }
}

function applyMark(element: Element): void {
  const document = element.ownerDocument
  switch (element.getAttribute(MARK)) {
    case "drop":
      element.remove()
      return
    case "controls":
      for (const control of element.querySelectorAll('button, [role="tooltip"]')) {
        control.remove()
      }
      element.removeAttribute(MARK)
      return
    case "plain":
      element.replaceWith(plainCode(element))
      return
    case "text":
      element.removeAttribute(MARK)
      spanOf(element)
      return
    case "value": {
      const line = document.createElement("p")
      line.textContent = element.getAttribute(MARK_VALUE) ?? ""
      element.replaceWith(line)
      return
    }
    case "term":
    case "term-list":
    case "fold":
      return
    case "chart":
      element.removeAttribute(MARK)
      element.removeAttribute(MARK_VALUE)
      return
    default:
      element.removeAttribute(MARK)
  }
}

/** 押せるパスの中身を押せない `code` にする。中身がすでに `code` 1つなら、それだけを残す。 */
function plainCode(element: Element): Element {
  const [only] = element.children
  if (element.children.length === 1 && only?.tagName === "CODE") {
    return only
  }
  const code = element.ownerDocument.createElement("code")
  code.append(...element.childNodes)
  return code
}
