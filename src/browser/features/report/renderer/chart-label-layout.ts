// グラフの線と棒の端に直接書く字の位置と、字のために取る余白の計算。描かずに数だけを返す。

export const LABEL_OFFSET = 8
const BAR_END_GAP = 6
export const ARROW_HEAD = 7
export const SERIES_SIDE_PADDING = 90
export const NAME_COLUMN_GAP = 12
export const NAME_ROW_PADDING = 22
export const NAME_ROW_STEP = 14
const NAME_STACK_STEP = NAME_ROW_STEP + BAR_END_GAP
export const REFERENCE_NAME_GAP = 14
export const SHARE_MARK_SIZE = 8
const SHARE_MARK_GAP = 5
export const SHARE_MARK_WIDTH = SHARE_MARK_SIZE + SHARE_MARK_GAP
const SHARE_INSIDE_PADDING = 6
const SHARE_TEXT_GAP = 10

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

/** 字を幅 `limit` に収まる行へ字の単位で折る。空の字は 1 行（空）。 */
export function wrapToWidth(
  text: string,
  measure: (text: string) => number,
  limit: number,
): string[] {
  const lines: string[] = []
  let line = ""
  for (const char of text) {
    if (line !== "" && measure(line + char) > limit) {
      lines.push(line)
      line = char
    } else {
      line += char
    }
  }
  return [...lines, line]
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

/** 棒の端に書く字。系列名を値の前に添える（系列が2つ以上のとき、各系列の先頭の棒だけ）。 */
export function barEndText(seriesName: string, value: unknown, locale?: string): string {
  return `${seriesName}  ${barValueText(value, locale)}`
}

/** 数は軸の目盛りと同じ桁区切り（小数は 6 桁まで）で書く。数でない値はそのまま。 */
export function barValueText(value: unknown, locale?: string): string {
  return typeof value === "number"
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value)
    : String(value)
}

/**
 * share の割合の数だけを返す。整数に丸めると 0 になる正の値は小数 1 桁で書き、それも 0.0 なら「<0.1」と書く。
 */
export function sharePercentText(percent: number): string {
  const rounded = Math.round(percent)
  if (rounded !== 0 || percent <= 0) {
    return String(rounded)
  }
  const tenth = percent.toFixed(1)
  return tenth === "0.0" ? "<0.1" : tenth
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
 * 字の矩形のうち、描いてよいものを返す（入力と同じ順の真偽値）。
 * `pinned` の矩形は重なっても必ず残し、ほかの矩形はそれを避ける。
 * 残りは `ranks` の小さいもの（同じなら前のもの）から順に、残した矩形と `BAR_END_GAP` 以上離れているものだけ残す。
 */
export function keepSeparated(
  boxes: readonly TextBox[],
  ranks: readonly number[],
  pinned: readonly boolean[] = [],
): boolean[] {
  const order = boxes
    .map((_, index) => index)
    .toSorted(
      (a, b) =>
        Number(pinned[b] === true) - Number(pinned[a] === true) ||
        (ranks[a] ?? 0) - (ranks[b] ?? 0) ||
        a - b,
    )
  const kept: TextBox[] = []
  const keeps = boxes.map(() => false)
  for (const index of order) {
    const box = boxes[index]
    if (box === undefined) {
      continue
    }
    const clear =
      pinned[index] === true ||
      kept.every(
        (other) =>
          box.right + BAR_END_GAP <= other.left ||
          other.right + BAR_END_GAP <= box.left ||
          box.bottom + BAR_END_GAP <= other.top ||
          other.bottom + BAR_END_GAP <= box.top,
      )
    if (clear) {
      kept.push(box)
      keeps[index] = true
    }
  }
  return keeps
}

/**
 * 間引かずに読ませたい字（`pinned`。系列名つき）どうしが重なるとき、縦にずらす量（px）を入力と同じ順で返す。
 * 左のものを動かさず、右のものを重ならなくなるまで `directions`（上は -1・下は 1）へ、ぶつかる字の外へ `BAR_END_GAP` 空けて動かす。
 */
export function stackPinned(
  boxes: readonly TextBox[],
  pinned: readonly boolean[],
  directions: readonly number[],
): number[] {
  const shifts = boxes.map(() => 0)
  const placed: TextBox[] = []
  const order = boxes
    .map((_, index) => index)
    .filter((index) => pinned[index] === true)
    .toSorted((a, b) => (boxes[a]?.left ?? 0) - (boxes[b]?.left ?? 0))
  for (const index of order) {
    const box = boxes[index]
    if (box === undefined) {
      continue
    }
    const upward = (directions[index] ?? -1) < 0
    let shift = 0
    const movedBy = (by: number): TextBox => ({
      ...box,
      top: box.top + by,
      bottom: box.bottom + by,
    })
    const blockers = (): TextBox[] => {
      const moved = movedBy(shift)
      return placed.filter(
        (other) =>
          moved.left < other.right &&
          other.left < moved.right &&
          moved.top < other.bottom + BAR_END_GAP &&
          other.top < moved.bottom + BAR_END_GAP,
      )
    }
    for (let [hit] = blockers(); hit !== undefined; [hit] = blockers()) {
      shift = upward ? hit.top - BAR_END_GAP - box.bottom : hit.bottom + BAR_END_GAP - box.top
    }
    shifts[index] = shift
    placed.push(movedBy(shift))
  }
  return shifts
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

/**
 * 系列名つきの字（系列が2つ以上のときの先頭の項目の字）のうち、縦棒で上（`upward`）か下へ積まれる字の数。
 * 系列名つきの字は間引かず、重なれば `stackPinned` が棒の端の字と同じ向きへ1段ずつ離すので、この数だけ段が要る。系列が1つなら 1。
 */
export function namedStackRows(firstValues: readonly unknown[], upward: boolean): number {
  if (firstValues.length < 2) {
    return 1
  }
  const downward = firstValues.filter((value) => typeof value === "number" && value < 0).length
  return Math.max(1, upward ? firstValues.length - downward : downward)
}

/**
 * 横棒の系列名つきの字が上へ積む段数。正の字と負の字は0を挟んで横に重ならず、どちらも上へ積むので、多いほうの数になる。
 */
export function horizontalNamedStackRows(firstValues: readonly unknown[]): number {
  if (firstValues.length < 2) {
    return 1
  }
  const negative = firstValues.filter((value) => typeof value === "number" && value < 0).length
  return Math.max(1, firstValues.length - negative, negative)
}

/** 字を縦に `rows` 段積んだ高さ（px）。 */
export function stackedTextHeight(rows: number): number {
  return NAME_ROW_STEP + (rows - 1) * NAME_STACK_STEP
}

/**
 * bar の端の字が描く領域の外へはみ出さないための余白。横棒は右に字の幅（`textWidth`）と、積む段があれば上に `upwardRows` 段分、縦棒は上に `upwardRows` 段。
 * 系列が2つ以上の横棒は、系列名の分（`SERIES_SIDE_PADDING`）より狭くしない。
 */
export function barEndPadding(
  horizontal: boolean,
  seriesCount: number,
  textWidth: number,
  upwardRows: number,
): Padding {
  const none = { left: 0, right: 0, top: 0, bottom: 0 }
  if (!horizontal) {
    return { ...none, top: NAME_ROW_PADDING + (upwardRows - 1) * NAME_STACK_STEP }
  }
  const named = seriesCount >= 2 ? SERIES_SIDE_PADDING : 0
  // 横棒の字は棒の中心に置き、積むと上（-1）へ上がる。先頭の帯の上端を越える分（字の半分の高さ＋積んだ高さ）を上に取る
  const top = upwardRows > 1 ? NAME_ROW_STEP / 2 + (upwardRows - 1) * NAME_STACK_STEP : 0
  return { ...none, top, right: Math.max(named, BAR_END_GAP + textWidth) }
}

/**
 * share の部分ごとの字の位置。幅に収まる部分は棒の中で部分の中心、収まらない部分（幅0を含む）は棒の下の凡例にする。
 * 凡例は部分の色の四角と字を、値（幅）の大きい順に左端から並べ、`total`（棒の全幅）を超える手前で次の行へ折る。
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
    .filter(({ width, textWidth }) => textWidth + SHARE_INSIDE_PADDING * 2 > width)
    .toSorted((a, b) => b.width - a.width)
  let row = 0
  let next = 0
  for (const { index, textWidth } of legend) {
    const unitWidth = SHARE_MARK_WIDTH + textWidth
    if (next > 0 && next + unitWidth > total) {
      row += 1
      next = 0
    }
    places[index] = { row, left: next }
    next += unitWidth + SHARE_TEXT_GAP
  }
  return places
}
