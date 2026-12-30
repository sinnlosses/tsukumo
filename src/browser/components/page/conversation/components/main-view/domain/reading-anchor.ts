// 読んでいる場所の目印を、印の付いた要素から選び、あとで引き直す。

import { turnElementOf } from "../../../domain/turn-mark.ts"
import { READING_REPORT_ATTRIBUTE, READING_ROW_ATTRIBUTE } from "./reading-mark.ts"

/** 中身が替わっても同じ印で見つかる要素。 */
type MarkTarget =
  | { readonly kind: "report-region"; readonly toolUseId: string; readonly region: string }
  | { readonly kind: "stream-row"; readonly row: string }

/** `turn` は、移った先のやり取りそのもの。中身がまだ描かれていなくても、あとで伸びても、依頼の上端を指す。 */
export type AnchorTarget = MarkTarget | { readonly kind: "turn"; readonly turnId: number }

/** 位置を保つ目印。`offsetPx` は読む面の上端からのずれ。印のある要素が見えていなければ `none`。 */
export type ReadingAnchor =
  | { readonly kind: "none" }
  | { readonly kind: "mark"; readonly target: AnchorTarget; readonly offsetPx: number }

/** 読む面の見えている範囲（画面の座標）。上端は、選んだやり取りの依頼を合わせる線（`--turn-stream-line`）。 */
export type ReadingBand = { readonly top: number; readonly bottom: number }

/**
 * 目印を引き直した結果。`target` は見つけた要素の今の印。
 * `drawing` は、レポートの器だけがあって節がまだ描かれていないとき。レポートの節は、器より遅れて描かれる。
 */
export type MarkSearch =
  | { readonly kind: "found"; readonly element: Element; readonly target: AnchorTarget }
  | { readonly kind: "drawing" }
  | { readonly kind: "gone" }

/** まだ中身の届いていない欄は、確定版に無いので目印にしない。 */
const MARKED_SELECTOR = `[${READING_ROW_ATTRIBUTE}], [${READING_REPORT_ATTRIBUTE}] [data-report-region]:not([data-report-region="pending"])`

/** 畳んだカードと、開いたあとに残る行。行は読む面の上端に留まる。 */
const FOLD_SELECTOR = `[data-turn-form] > [${READING_ROW_ATTRIBUTE}]`

/** 留まっている行は、中身が動いても画面上の位置が変わらないので、目印にすると位置を保てない。 */
const STICKY_SELECTOR = `[data-turn-form="opened"] > [${READING_ROW_ATTRIBUTE}]`

/** 上端をまたぐ要素は、下にこれだけ見えていれば読んでいるとみなす（1行の高さほど。px）。 */
const READ_REST_PX = 24

/**
 * 見えている要素のうち、いちばん上の要素。
 * 上端が隠れた要素を飛ばして次の要素を選ぶと、2つの間に行が足されたとき、読んでいる文が動く。
 */
export function readingElementIn(root: Element, band: ReadingBand): Element | undefined {
  return [...root.querySelectorAll(MARKED_SELECTOR)].find((element) => {
    if (element.matches(STICKY_SELECTOR) || closedDetailsAround(element) !== undefined) {
      return false
    }
    const rect = element.getBoundingClientRect()
    return (
      rect.height > 0 &&
      rect.top < band.bottom &&
      (rect.top >= band.top || rect.bottom - band.top >= READ_REST_PX)
    )
  })
}

/**
 * 行の中身の上端（画面の座標）。行の内側の余白は、流れと「作業の経過」で違う。
 * 畳んだカードは、開いて留まる行に替わっても動かない、やり取りの要素の上端で測る。
 */
export function readingTopOf(element: Element): number {
  if (element.matches(FOLD_SELECTOR) && element.parentElement !== null) {
    return element.parentElement.getBoundingClientRect().top
  }
  const padding = Number.parseFloat(getComputedStyle(element).paddingTop)
  return element.getBoundingClientRect().top + (Number.isFinite(padding) ? padding : 0)
}

export function readingAnchorOf(element: Element, band: ReadingBand): ReadingAnchor {
  const target = anchorTargetOf(element)
  return target === undefined
    ? { kind: "none" }
    : { kind: "mark", target, offsetPx: readingTopOf(element) - band.top }
}

export function turnAnchorOf(turn: Element, turnId: number, band: ReadingBand): ReadingAnchor {
  return {
    kind: "mark",
    target: { kind: "turn", turnId },
    offsetPx: readingTopOf(turn) - band.top,
  }
}

/** 目印の要素を印で引き直す。「作業の経過」に畳まれたものも返す。 */
export function findMarked(root: Element, target: AnchorTarget, known?: Element): MarkSearch {
  if (target.kind === "turn") {
    const turn = turnElementOf(root, target.turnId)
    return turn === undefined ? { kind: "gone" } : { kind: "found", element: turn, target }
  }
  // 書きかけの節は、図の節が先頭に入ると番号がずれるので、覚えた要素を印より先に見る。
  // React は並びが変わると要素を別の行やレポートに使い回すので、要素が残っているだけでは足りない。
  const current = known?.isConnected === true ? anchorTargetOf(known) : undefined
  // 開いたやり取りでは、残る行と依頼の吹き出しが同じ印を持つので、行の印も覚えた要素を先に見る。
  if (
    known !== undefined &&
    current !== undefined &&
    (isSameReport(current, target) || isSameMark(current, target))
  ) {
    return { kind: "found", element: known, target: current }
  }
  const marked = [...root.querySelectorAll(MARKED_SELECTOR)].map((element) => ({
    element,
    mark: anchorTargetOf(element),
  }))
  const found = marked.find(({ mark }) => mark !== undefined && isSameMark(mark, target))
  if (found !== undefined) {
    return { kind: "found", element: found.element, target }
  }
  const drawing =
    target.kind === "report-region" &&
    !marked.some(({ mark }) => mark !== undefined && isSameReport(mark, target)) &&
    [...root.querySelectorAll(`[${READING_REPORT_ATTRIBUTE}]`)].some(
      (report) => report.getAttribute(READING_REPORT_ATTRIBUTE) === target.toolUseId,
    )
  return { kind: drawing ? "drawing" : "gone" }
}

/** 要素を囲んで隠している、いちばん内側の閉じた `<details>`。要素自身は、閉じていても見えるので数えない。 */
export function closedDetailsAround(element: Element): HTMLDetailsElement | undefined {
  return element.parentElement?.closest<HTMLDetailsElement>("details:not([open])") ?? undefined
}

export function openDetailsAround(element: Element): void {
  for (
    let details = closedDetailsAround(element);
    details !== undefined;
    details = closedDetailsAround(details)
  ) {
    details.open = true
  }
}

function isSameReport(one: MarkTarget, other: MarkTarget): boolean {
  return (
    one.kind === "report-region" &&
    other.kind === "report-region" &&
    one.toolUseId === other.toolUseId
  )
}

function isSameMark(one: MarkTarget, other: MarkTarget): boolean {
  return one.kind === "stream-row"
    ? other.kind === "stream-row" && one.row === other.row
    : other.kind === "report-region" && isSameReport(one, other) && one.region === other.region
}

function anchorTargetOf(element: Element): MarkTarget | undefined {
  const row = element.getAttribute(READING_ROW_ATTRIBUTE)
  if (row !== null) {
    return { kind: "stream-row", row }
  }
  const toolUseId = element
    .closest(`[${READING_REPORT_ATTRIBUTE}]`)
    ?.getAttribute(READING_REPORT_ATTRIBUTE)
  if (toolUseId === undefined || toolUseId === null) {
    return undefined
  }
  const region = [
    element.getAttribute("data-report-region"),
    element.getAttribute("data-report-section") ?? element.id,
  ].join(":")
  return { kind: "report-region", toolUseId, region }
}
