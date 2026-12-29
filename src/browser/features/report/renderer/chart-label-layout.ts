// グラフの線と棒の端に直接書く字の位置と、字のために取る余白の計算。描かずに数だけを返す。

import { phrasesOf } from "../../../domain/report/phrase.ts"
import { horizontalBarHeightOf } from "../domain/chart-config.ts"

export const LABEL_OFFSET = 8
const BAR_END_GAP = 6
export const ARROW_HEAD = 7
export const SERIES_SIDE_PADDING = 90
export const NAME_COLUMN_GAP = 12
/** 項目名の列に使う幅の上限（図の幅に対する割合）。 */
export const NAME_COLUMN_SHARE = 0.4
/** Chart.js の縦の軸が目盛りの字の外に取る幅（字の左右の余白 3px ずつと目盛り線 8px）。 */
const AXIS_TICK_ROOM = 14
/** 目盛りの字の行の高さ（Chart.js の既定の 12px × 1.2 を切り上げ）。 */
export const NAME_LINE_HEIGHT = 15
const NAME_BAND_PADDING = 8
export const NAME_ROW_PADDING = 22
export const NAME_ROW_STEP = 14
export const NAME_STACK_STEP = NAME_ROW_STEP + BAR_END_GAP
export const REFERENCE_NAME_GAP = 14
export const SHARE_MARK_SIZE = 8
const SHARE_MARK_GAP = 5
export const SHARE_MARK_WIDTH = SHARE_MARK_SIZE + SHARE_MARK_GAP
const SHARE_INSIDE_PADDING = 6
const SHARE_TEXT_GAP = 10
/** 行が2つ以上の share の、行の名前とその下の棒の間。 */
export const SHARE_ROW_NAME_GAP = 4
/** 行が2つ以上の share の、棒（注記があればその字）と次の行の名前の間。 */
const SHARE_ROW_GAP = 14

type ShareSegment = {
  /** 部分の幅（px）。 */
  readonly width: number
  /** 名前と割合を並べた字の幅（px）。 */
  readonly textWidth: number
}

export type ShareLabelPlace = {
  /** -1 は棒の中。0 以上は棒の下の行の番号。 */
  readonly row: number
  /** 棒の中は字の左端、棒の下は部分の色の四角の左端（px。棒の左端を 0 とする）。字は四角の右に続く。 */
  readonly left: number
}

export type Padding = ChartInstance["options"]["layout"]["padding"]

/**
 * 縦の位置 `ys` が近いものを、上から順に押し下げて離す。返す並びは入力と同じ順。
 * 隣り合う札の中心の間は、2つの高さ（`heights`。省くと `gap`）の平均を空ける。
 */
export function spreadLabels(
  ys: readonly number[],
  gap: number,
  heights: readonly number[] = ys.map(() => gap),
): number[] {
  const order = ys.map((_, index) => index).toSorted((a, b) => (ys[a] ?? 0) - (ys[b] ?? 0))
  const spread = [...ys]
  let previous = Number.NEGATIVE_INFINITY
  let previousHeight = gap
  for (const index of order) {
    const height = heights[index] ?? gap
    const placed = Math.max(ys[index] ?? 0, previous + (previousHeight + height) / 2)
    spread[index] = placed
    previous = placed
    previousHeight = height
  }
  return spread
}

/**
 * 線端の系列名の札を行に分ける。`limit`（右の余白の上限）に収まるなら1行。
 * 収まらず、先頭より後ろに開き括弧があるときは、最後の開き括弧の前で2行に折る。括弧が無ければ1行のまま。
 */
export function lineEndLabelLines(
  text: string,
  measure: (text: string) => number,
  limit: number,
): string[] {
  if (measure(text) + LABEL_OFFSET <= limit) {
    return [text]
  }
  const open = Math.max(text.lastIndexOf("（"), text.lastIndexOf("("))
  return open > 0 ? [text.slice(0, open), text.slice(open)] : [text]
}

export type NamePlace = {
  /** 名前の中心の横の位置（px）。 */
  readonly x: number
  /** 0 は線の上端のすぐ上、1 以上はその上の段。 */
  readonly row: number
}

/**
 * 横棒の基準線の名前の置き方。`ats` は線の横の位置、`widths` は名前の幅で、返す並びは入力と同じ順。
 * 左の名前から順に1段へ詰め、幅の合計が `total` に収まらなくなったら次の段へ出す。
 * 各段は両端（0 と `total`）の内側に収め、隣の名前とは `gap` を空ける。
 */
export function placeNamesInRows(
  ats: readonly number[],
  widths: readonly number[],
  total: number,
  gap: number,
): NamePlace[] {
  const order = ats.map((_, index) => index).toSorted((a, b) => (ats[a] ?? 0) - (ats[b] ?? 0))
  const rows: number[][] = [[]]
  let used = 0
  for (const index of order) {
    const width = widths[index] ?? 0
    const current = rows[rows.length - 1] ?? []
    const needed = used + width + (current.length === 0 ? 0 : gap)
    if (current.length > 0 && needed > total) {
      rows.push([index])
      used = width
    } else {
      current.push(index)
      used = needed
    }
  }
  const places: NamePlace[] = ats.map(() => ({ x: 0, row: 0 }))
  rows.forEach((members, row) => {
    const centers = members.map((index) => ats[index] ?? 0)
    const halves = members.map((index) => (widths[index] ?? 0) / 2)
    const apart = (a: number, b: number): number => (halves[a] ?? 0) + (halves[b] ?? 0) + gap
    centers.forEach((_, at) => {
      const left = Math.max(centers[at] ?? 0, halves[at] ?? 0)
      centers[at] = at === 0 ? left : Math.max(left, (centers[at - 1] ?? 0) + apart(at - 1, at))
    })
    for (let at = centers.length - 1; at >= 0; at -= 1) {
      const right = Math.min(centers[at] ?? 0, total - (halves[at] ?? 0))
      centers[at] =
        at === centers.length - 1
          ? right
          : Math.min(right, (centers[at + 1] ?? 0) - apart(at, at + 1))
    }
    members.forEach((index, at) => {
      places[index] = { x: centers[at] ?? 0, row }
    })
  })
  return places
}

/**
 * 基準線の名前を行に分ける。折り方は線端の札と同じで、`limit`（右の余白の上限）に収まらない行は末尾を省略記号で切る。
 */
export function referenceLabelLines(
  text: string,
  measure: (text: string) => number,
  limit: number,
): string[] {
  const room = limit - LABEL_OFFSET
  return lineEndLabelLines(text, measure, limit).map((line) => truncateToWidth(line, measure, room))
}

/** 幅が `limit` に収まらない字は、末尾を省略記号で切って収める。収まる字はそのまま返す。 */
export function truncateToWidth(
  text: string,
  measure: (text: string) => number,
  limit: number,
): string {
  if (measure(text) <= limit) {
    return text
  }
  const chars = [...text]
  let length = chars.length
  while (length > 0 && measure(`${chars.slice(0, length).join("")}…`) > limit) {
    length -= 1
  }
  return `${chars.slice(0, length).join("")}…`
}

/** 字を幅 `limit` に収まる行へ語の境目で折る。語1つが幅を超えるときだけ字の単位で折る。空の字は 1 行（空）。 */
export function wrapToWidth(
  text: string,
  measure: (text: string) => number,
  limit: number,
): string[] {
  const lines: string[] = []
  let line = ""
  for (const piece of phrasesOf(text)) {
    if (measure((line + piece).trimEnd()) <= limit) {
      line += piece
      continue
    }
    if (line.trim() !== "") {
      lines.push(line.trimEnd())
    }
    line = ""
    for (const char of piece.trimStart()) {
      if (line !== "" && measure(line + char) > limit) {
        lines.push(line)
        line = char
      } else {
        line += char
      }
    }
  }
  return [...lines, line.trimEnd()]
}

/**
 * 横棒の項目名1行の幅の上限。Chart.js は縦の軸の幅を左右の余白を除いた残りの半分で打ち切り、超えた字は頭が欠けるので、その内側にも収める。
 */
export function nameColumnLimit(chartWidth: number, sidePadding: number): number {
  return Math.min(chartWidth * NAME_COLUMN_SHARE, (chartWidth - sidePadding) / 2 - AXIS_TICK_ROOM)
}

/**
 * 横棒の入れ物の高さ。項目名の行数（`lineCounts`。項目ごと）の最大が全部の帯に入る高さにし、1項目を `rowHeight` より低くしない。
 */
export function horizontalBarsHeight(lineCounts: readonly number[], rowHeight: number): number {
  const band = Math.max(
    rowHeight,
    Math.max(1, ...lineCounts) * NAME_LINE_HEIGHT + NAME_BAND_PADDING,
  )
  return horizontalBarHeightOf(lineCounts.length, band)
}

/** `head` に続けて `items` を「・」で並べ、幅 `limit` を超える手前の項目の区切りで行を折る。 */
export function wrapItems(
  head: string,
  items: readonly string[],
  measure: (text: string) => number,
  limit: number,
): string[] {
  const lines: string[] = []
  let line = `${head}${items[0] ?? ""}`
  for (const item of items.slice(1)) {
    const joined = `${line}・${item}`
    if (measure(joined) > limit) {
      lines.push(line)
      line = item
    } else {
      line = joined
    }
  }
  return [...lines, line]
}

/** 線端の札の右の余白。折ったあとの行の幅の最大に字の間隔を足し、`limit` を上限にする。札が無ければ 0。 */
export function lineEndPadding(lineWidths: readonly number[], limit: number): number {
  return lineWidths.length === 0 ? 0 : Math.min(limit, Math.max(...lineWidths) + LABEL_OFFSET)
}

/**
 * arrow の図の左右の余白。前後の数字は矢じりのそばに書くので、値が軸の端に近いと数字が描く領域の外へはみ出す（`overhang`）。
 * 左は、そのはみ出しの外側に項目名の列（`nameWidth`）を取る。矢じりの無い span は `head` を 0 にする。
 */
export function arrowPadding(
  nameWidth: number,
  valueWidth: number,
  head: number = ARROW_HEAD,
): { readonly left: number; readonly right: number; readonly overhang: number } {
  const overhang = head + LABEL_OFFSET + valueWidth
  return { left: nameWidth + NAME_COLUMN_GAP + overhang, right: overhang, overhang }
}

/** 線端と円の部分に書く、名前を値の前に添えた字。 */
export function barEndText(
  seriesName: string,
  value: unknown,
  format: (value: unknown) => string,
): string {
  return `${seriesName}  ${format(value)}`
}

/** 値の字の小数の桁の、ふだんの上限と、小さい値だけの図で広げる上限。 */
const VALUE_DIGITS_USUAL = 2
const VALUE_DIGITS_MAX = 5

/**
 * 1つの図の値の字を作る。数は軸の目盛りと同じ桁区切りで書き、小数の桁は図の中でいちばん長い値にそろえる
 * （2 桁まで。いちばん大きい値が 1 未満の図は、その値が 2 桁の有効数字で読める桁まで）。数でない値はそのまま。
 * `values` は図の全部の値で、浮き棒の組は中の数を数える。
 */
export function barValueFormatOf(
  values: readonly unknown[],
  locale?: string,
): (value: unknown) => string {
  const numbers = values.flat().filter((value) => typeof value === "number")
  const largest = Math.max(0, ...numbers.map(Math.abs))
  const limit =
    largest === 0
      ? VALUE_DIGITS_USUAL
      : Math.min(
          VALUE_DIGITS_MAX,
          Math.max(VALUE_DIGITS_USUAL, 1 - Math.floor(Math.log10(largest))),
        )
  const trimmed = new Intl.NumberFormat("en-US", { maximumFractionDigits: limit })
  const digits = Math.max(
    0,
    ...numbers.map((value) => trimmed.format(value).split(".")[1]?.length ?? 0),
  )
  const format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return (value) => (typeof value === "number" ? format.format(value) : String(value))
}

/**
 * share の割合と funnel の率の数だけを返す。整数に丸めると 0 になる正の値は小数 1 桁で書き、それも 0.0 なら「<0.1」と書く。
 */
export function sharePercentText(percent: number): string {
  const rounded = Math.round(percent)
  if (rounded !== 0 || percent <= 0) {
    return String(rounded)
  }
  const tenth = percent.toFixed(1)
  return tenth === "0.0" ? "<0.1" : tenth
}

/**
 * 段ごとの残った数から、前の段から進んだ率の字（「45%」）を返す。最初の段と、前の段が 0 の段は率を持たない。
 * 1つでも減った段は、整数に丸めて 100% になっても 99% と書く。
 */
export function stageRateTexts(values: readonly unknown[]): (string | undefined)[] {
  return values.map((value, index) => {
    const previous = index === 0 ? undefined : values[index - 1]
    if (typeof value !== "number" || typeof previous !== "number" || previous <= 0) {
      return undefined
    }
    const percent = (value / previous) * 100
    return `${sharePercentText(percent < 100 ? Math.min(percent, 99) : percent)}%`
  })
}

export type BarEndPlace = {
  /** 棒の端から字の基点までの横のずれ（px）。 */
  readonly dx: number
  /** 棒の端から字の基点までの縦のずれ（px。下が正）。 */
  readonly dy: number
  readonly align: CanvasTextAlign
  readonly baseline: CanvasTextBaseline
}

/**
 * 棒の端の字の置き方。0 と正の値は棒の頭の外（縦棒は上、横棒は右）、負の値は棒が伸びる側の端の外（縦棒は下、横棒は左）。
 */
export function barEndPlace(horizontal: boolean, value: unknown): BarEndPlace {
  const negative = typeof value === "number" && value < 0
  if (horizontal) {
    return negative
      ? { dx: -BAR_END_GAP, dy: 0, align: "right", baseline: "middle" }
      : { dx: BAR_END_GAP, dy: 0, align: "left", baseline: "middle" }
  }
  return negative
    ? { dx: 0, dy: BAR_END_GAP, align: "center", baseline: "top" }
    : { dx: 0, dy: -BAR_END_GAP, align: "center", baseline: "bottom" }
}

export type TextBox = {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/**
 * 字の矩形ごとの、描くときの縦のずれ（px。入力と同じ順。描けないものは undefined）。
 * `ranks` の小さいもの（同じなら前のもの）から順に、置いた矩形と `BAR_END_GAP` 以上離れる位置に置く。
 * 元の位置で重なるものは、`lifts` の段数まで `NAME_STACK_STEP` ずつ上へ、上辺が `ceiling` を越えない範囲で試す。
 */
export function placeSeparated(
  boxes: readonly TextBox[],
  ranks: readonly number[],
  lifts: readonly number[] = [],
  ceiling: number = -Infinity,
): (number | undefined)[] {
  const order = boxes
    .map((_, index) => index)
    .toSorted((a, b) => (ranks[a] ?? 0) - (ranks[b] ?? 0) || a - b)
  const kept: TextBox[] = []
  const offsets = boxes.map((): number | undefined => undefined)
  for (const index of order) {
    const box = boxes[index]
    if (box === undefined) {
      continue
    }
    const offset = Array.from({ length: (lifts[index] ?? 0) + 1 }, (_, step) =>
      step === 0 ? 0 : -step * NAME_STACK_STEP,
    ).find((by) => {
      const top = box.top + by
      const bottom = box.bottom + by
      return (
        (by === 0 || top >= ceiling) &&
        kept.every(
          (other) =>
            box.right + BAR_END_GAP <= other.left ||
            other.right + BAR_END_GAP <= box.left ||
            bottom + BAR_END_GAP <= other.top ||
            other.bottom + BAR_END_GAP <= top,
        )
      )
    })
    if (offset !== undefined) {
      kept.push({ ...box, top: box.top + offset, bottom: box.bottom + offset })
      offsets[index] = offset
    }
  }
  return offsets
}

export type Segment = {
  readonly from: { readonly x: number; readonly y: number }
  readonly to: { readonly x: number; readonly y: number }
}

/** 線の太さの分、線分と字の間に空ける幅。 */
const SEGMENT_CLEARANCE = 2

/** `area` に収まり、どの線分も通らない最初の箱の位置。無ければ -1。 */
export function clearBoxIndex(
  boxes: readonly TextBox[],
  area: TextBox,
  segments: readonly Segment[],
): number {
  return boxes.findIndex(
    (box) =>
      box.left >= area.left &&
      box.right <= area.right &&
      box.top >= area.top &&
      box.bottom <= area.bottom &&
      !segments.some((segment) => crossesBox(segment, box)),
  )
}

/**
 * 値のラベルを間引くときの優先順位（小さいほど先に残す）。
 * 強調の項目 0、最大の値 1、最小の値 2、それ以外 3。数でない値は最大・最小に数えない。
 */
export function barLabelRanks(
  values: readonly unknown[],
  emphasized: readonly boolean[],
): number[] {
  const numbers = values.flatMap((value) => (typeof value === "number" ? [value] : []))
  const high = Math.max(...numbers)
  const low = Math.min(...numbers)
  const highAt = values.indexOf(high)
  const lowAt = values.indexOf(low)
  return values.map((_, index) => {
    if (emphasized[index] === true) {
      return 0
    }
    if (index === highAt) {
      return 1
    }
    return index === lowAt ? 2 : 3
  })
}

/**
 * 縦棒の字の箱を描く領域の左右の端（`areaLeft`・`areaRight`）の内側へ寄せる横のずれ（px）。
 * はみ出さなければ 0。領域より広い箱は左端に合わせる。
 */
export function shiftIntoArea(box: TextBox, areaLeft: number, areaRight: number): number {
  if (box.right - box.left >= areaRight - areaLeft || box.left < areaLeft) {
    return areaLeft - box.left
  }
  return box.right > areaRight ? areaRight - box.right : 0
}

/**
 * 目盛りを組んだあとの範囲（`range`。刻み `step`・軸の実寸 `axisExtent` px）で、最も負の値（`mostNegative`）の棒の端の外に
 * 字（`labelExtent` px）と間が残る、刻みの倍数で下げた最初の最小値。すでに足りる・負の値が無い・字と間が軸に収まらないときは `range.min` のまま。
 */
export function minForNegativeLabels(
  range: { readonly min: number; readonly max: number },
  step: number,
  mostNegative: number,
  labelExtent: number,
  axisExtent: number,
): number {
  const needed = labelExtent + BAR_END_GAP
  if (mostNegative >= 0 || step <= 0 || axisExtent <= 0 || needed >= axisExtent) {
    return range.min
  }
  const roomAt = (min: number): number => ((mostNegative - min) / (range.max - min)) * axisExtent
  let min = range.min
  for (let count = 0; roomAt(min) < needed && count < 1000; count += 1) {
    // 刻みが小数でも、足した目盛りに浮動小数の誤差を残さない
    min = Number((min - step).toPrecision(12))
  }
  return min
}

/** bar の端の字が描く領域の外へはみ出さないための余白。横棒は右に字の幅（`textWidth`）、縦棒は上に字の1行。 */
export function barEndPadding(horizontal: boolean, textWidth: number): Padding {
  const none = { left: 0, right: 0, top: 0, bottom: 0 }
  return horizontal
    ? { ...none, right: BAR_END_GAP + textWidth }
    : { ...none, top: NAME_ROW_PADDING }
}

/**
 * share の部分ごとの字の位置。幅に収まる部分は棒の中で部分の中心、収まらない部分（幅0を含む）は棒の下の凡例にする。
 * 凡例は部分の色の四角と字を、値（幅）の大きい順に `total`（棒の全幅）の中へ {@link markedRows} で並べる。
 */
export function shareLabelRows(
  segments: readonly ShareSegment[],
  total: number,
): ShareLabelPlace[] {
  let start = 0
  const places: ShareLabelPlace[] = segments.map(({ width, textWidth }) => {
    const center = start + width / 2
    start += width
    return { row: -1, left: center - textWidth / 2 }
  })
  const legend = segments
    .map((segment, index) => ({ ...segment, index }))
    .filter(({ width, textWidth }) => !fitsInSharePart(textWidth, width))
    .toSorted((a, b) => b.width - a.width)
  const rows = markedRows(
    legend.map(({ textWidth }) => textWidth),
    total,
  )
  legend.forEach(({ index }, at) => {
    places[index] = rows[at] ?? { row: 0, left: 0 }
  })
  return places
}

/** share の部分（幅 `width`）の中に、幅 `textWidth` の字が左右の余白つきで収まるか。 */
export function fitsInSharePart(textWidth: number, width: number): boolean {
  return textWidth + SHARE_INSIDE_PADDING * 2 <= width
}

export type ShareRowLayout = {
  /** 1行の帯の高さ。棒は帯の中央に描かれる。 */
  readonly band: number
  /** 先頭の行の名前と末尾の行の注記が、帯からはみ出す高さ。 */
  readonly top: number
  readonly bottom: number
}

/**
 * 行が2つ以上の share の縦の配置。棒の上に行の名前（`nameLines` 行）、棒の下に注記（`noteHeight`）の高さを空ける。
 * Chart.js の項目の軸は描く領域を等分するので、どの行も同じ高さにする。
 */
export function shareRowLayoutOf(
  nameLines: number,
  barThickness: number,
  noteHeight: number,
): ShareRowLayout {
  const above = nameLines * NAME_LINE_HEIGHT + SHARE_ROW_NAME_GAP
  const between = above + SHARE_ROW_GAP + noteHeight
  return {
    band: barThickness + between,
    top: Math.max(0, above - between / 2),
    bottom: Math.max(0, noteHeight - between / 2),
  }
}

/**
 * 色の四角と字（幅 `textWidths`）の組を渡した順に並べ、`total` を超える手前で次の行へ折り、行ごとに `total` の中央へ寄せる。
 * `total` より広い組は左端から置く。`left` は四角の左端。
 */
export function markedRows(textWidths: readonly number[], total: number): ShareLabelPlace[] {
  const rowWidths: number[] = []
  const places = textWidths.map((textWidth) => {
    const unitWidth = SHARE_MARK_WIDTH + textWidth
    const joined = (rowWidths.at(-1) ?? Infinity) + SHARE_TEXT_GAP + unitWidth
    if (joined > total) {
      rowWidths.push(unitWidth)
    } else {
      rowWidths[rowWidths.length - 1] = joined
    }
    const row = rowWidths.length - 1
    return { row, left: (rowWidths[row] ?? 0) - unitWidth }
  })
  return places.map(({ row, left }) => ({
    row,
    left: left + Math.max(0, (total - (rowWidths[row] ?? 0)) / 2),
  }))
}

function crossesBox({ from, to }: Segment, box: TextBox): boolean {
  const [enterX, leaveX] = ratiosWithin(
    from.x,
    to.x - from.x,
    box.left - SEGMENT_CLEARANCE,
    box.right + SEGMENT_CLEARANCE,
  )
  const [enterY, leaveY] = ratiosWithin(
    from.y,
    to.y - from.y,
    box.top - SEGMENT_CLEARANCE,
    box.bottom + SEGMENT_CLEARANCE,
  )
  return Math.max(0, enterX, enterY) <= Math.min(1, leaveX, leaveY)
}

// 1軸の座標が `start` から `delta` 進む間で、[low, high] に入っている割合の区間（入らなければ空の区間）。
function ratiosWithin(
  start: number,
  delta: number,
  low: number,
  high: number,
): readonly [number, number] {
  if (delta === 0) {
    return start >= low && start <= high ? [-Infinity, Infinity] : [Infinity, -Infinity]
  }
  const first = (low - start) / delta
  const second = (high - start) / delta
  return first < second ? [first, second] : [second, first]
}
