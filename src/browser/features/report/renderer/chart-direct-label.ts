// グラフの凡例を出さない代わりに、系列名・項目名を線と棒の端に直接書く Chart.js の plugin。
// arrow・slope・span・share の種類と系列名は `options.plugins["tsukumo-direct-label"]` から読む。
// 折れ線・棒の基準線と点の注記も、系列名の札と重ならないよう同じ plugin で描く。

import { SHARE_BAR_THICKNESS } from "../domain/chart-config.ts"
import { DIRECT_LABEL_PLUGIN_ID, directLabelOptionOf } from "./chart-direct-label-option.ts"
import {
  ARROW_HEAD,
  arrowPadding,
  barEndPadding,
  barEndPlace,
  type BarEndPlace,
  barEndText,
  barLabelRanks,
  barValueText,
  keepSeparated,
  LABEL_OFFSET,
  minForNegativeLabels,
  horizontalNamedStackRows,
  namedStackRows,
  NAME_COLUMN_GAP,
  NAME_ROW_STEP,
  lineEndPadding,
  NAME_ROW_PADDING,
  type Padding,
  SERIES_SIDE_PADDING,
  SHARE_MARK_SIZE,
  SHARE_MARK_WIDTH,
  shiftIntoArea,
  type ShareLabelPlace,
  shareLabelRows,
  sharePercentText,
  spreadLabels,
  stackedTextHeight,
  stackPinned,
  type TextBox,
  truncateToWidth,
} from "./chart-label-layout.ts"
import {
  drawLineEnds,
  drawText,
  labelFont,
  LABEL_GAP,
  lineEndSeriesPadding,
  measuredWidth,
  widestText,
} from "./chart-line-end.ts"
import {
  annotationHeadroom,
  annotationListHeight,
  chartMarksOf,
  drawAnnotations,
  barReferenceRowCount,
  drawBarReferences,
  referenceLinesOf,
  widenToReferences,
} from "./chart-reference-mark.ts"
import { resolveColor } from "./theme-color.ts"

const BAR_VALUE_WEIGHT = 600
const VALUE_HALO_WIDTH = 5
const PIE_SIDE_PADDING = 90
const PIE_VERTICAL_PADDING = 24
const SLOPE_SIDE_PADDING = 130
/** slope の左右の余白の上限（図の幅に対する割合）。狭い図でも線の区間を残す。 */
const SLOPE_SIDE_SHARE = 0.3
const NAME_COLUMN_SHARE = 0.4
const SHARE_ROW_HEIGHT = 18
const SHARE_ROW_GAP = 8
const SHARE_BAR_MARGIN = 12

export const directLabelPlugin = {
  id: DIRECT_LABEL_PLUGIN_ID,
  beforeLayout: (chart: ChartInstance): void => {
    const padding = paddingFor(chart)
    chart.options.layout.padding = padding
    truncateHorizontalNames(chart)
    if (directLabelOptionOf(chart)?.mode === "share") {
      fitShareHeight(chart, padding.top + padding.bottom)
    }
  },
  afterDataLimits: (
    chart: ChartInstance,
    { scale }: { readonly scale: { readonly id: string; min: number; max: number } },
  ): void => {
    widenToReferences(chart, scale)
  },
  afterBuildTicks: (chart: ChartInstance, { scale }: { readonly scale: ValueScale }): void => {
    widenForNegativeLabels(chart, scale)
  },
  afterDatasetsDraw: (chart: ChartInstance): void => {
    const { ctx } = chart
    ctx.save()
    ctx.fillStyle = Chart.defaults.color
    ctx.font = labelFont()
    const option = directLabelOptionOf(chart)
    if (option?.mode === "arrow") {
      drawArrows(chart, option.names)
    } else if (option?.mode === "span") {
      drawSpans(chart)
    } else if (option?.mode === "share") {
      drawShare(chart)
    } else if (option?.mode === "slope") {
      drawSlope(chart)
    } else if (chart.config.type === "pie") {
      drawPie(chart, option?.mode === "values")
    } else if (chart.config.type === "line") {
      drawLineEnds(chart, option?.mode === "values")
    } else if (chart.config.type === "bar") {
      drawBarReferences(chart)
      drawBarEnds(chart)
    }
    drawAnnotations(chart)
    ctx.restore()
  },
}

function fitShareHeight(chart: ChartInstance, labelPadding: number): void {
  const container = chart.canvas.parentElement
  if (container !== null) {
    container.style.height = `${String(SHARE_BAR_MARGIN * 2 + SHARE_BAR_THICKNESS + labelPadding)}px`
  }
}

function paddingFor(chart: ChartInstance): Padding {
  const none = { left: 0, right: 0, top: 0, bottom: 0 }
  const option = directLabelOptionOf(chart)
  if (option?.mode === "arrow") {
    const { left, right } = arrowExtent(chart, ARROW_HEAD)
    return { ...none, left, right, top: NAME_ROW_PADDING }
  }
  if (option?.mode === "span") {
    const { left, right } = arrowExtent(chart, 0)
    return { ...none, left, right }
  }
  if (option?.mode === "share") {
    const rows = shareRows(chart).reduce((most, { row }) => Math.max(most, row + 1), 0)
    return {
      ...none,
      top: annotationHeadroom(chart),
      bottom: rows === 0 ? 0 : SHARE_ROW_GAP + rows * SHARE_ROW_HEIGHT,
    }
  }
  if (option?.mode === "slope") {
    return { ...none, ...slopePadding(chart) }
  }
  const seriesCount = chart.data.datasets.length
  switch (chart.config.type) {
    case "pie":
      return {
        ...none,
        left: PIE_SIDE_PADDING,
        right: PIE_SIDE_PADDING,
        top: PIE_VERTICAL_PADDING,
        bottom: PIE_VERTICAL_PADDING,
      }
    case "line": {
      return {
        ...none,
        right: Math.max(
          lineEndSeriesPadding(chart, option?.mode === "values"),
          referenceRightPadding(chart),
        ),
      }
    }
    case "bar": {
      const horizontal = chart.options.indexAxis === "y"
      const base = barEndPadding(
        horizontal,
        seriesCount,
        barEndTextWidth(chart),
        horizontal
          ? horizontalNamedStackRows(firstValuesOf(chart))
          : namedStackRows(firstValuesOf(chart), true),
      )
      const withNotes = horizontal ? base : { ...base, bottom: noteListPadding(chart) }
      if (chartMarksOf(chart).references.length === 0) {
        return withNotes
      }
      return horizontal
        ? { ...withNotes, top: Math.max(base.top, barReferenceTopPadding(chart)) }
        : { ...withNotes, right: Math.max(base.right, referenceRightPadding(chart)) }
    }
    default:
      return none
  }
}

function noteListPadding(chart: ChartInstance): number {
  chart.ctx.save()
  chart.ctx.font = labelFont()
  const height = annotationListHeight(chart)
  chart.ctx.restore()
  return height
}

function barReferenceTopPadding(chart: ChartInstance): number {
  chart.ctx.save()
  chart.ctx.font = labelFont()
  const rows = barReferenceRowCount(chart)
  chart.ctx.restore()
  return NAME_ROW_PADDING + (rows - 1) * NAME_ROW_STEP
}

function referenceRightPadding(chart: ChartInstance): number {
  const { references } = chartMarksOf(chart)
  if (references.length === 0) {
    return 0
  }
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const widths = references.flatMap(({ label }) =>
    referenceLinesOf(ctx, label).map((line) => ctx.measureText(line).width),
  )
  ctx.restore()
  return lineEndPadding(widths, SERIES_SIDE_PADDING)
}

function barValueFont(): string {
  return `${String(BAR_VALUE_WEIGHT)} ${labelFont()}`
}

// 項目名と前後の数字の字の幅から、左右の余白を決める。`beforeLayout` でも呼ぶので、描く領域（`chartArea`）はまだ無く、読まない。
function arrowExtent(chart: ChartInstance, head: number) {
  const { ctx } = chart
  const values = (chart.data.datasets[0]?.data ?? []).flatMap((pair) =>
    Array.isArray(pair) ? pair.filter((value) => typeof value === "number").map(String) : [],
  )
  const names = measuredWidth(ctx, chart.data.labels)
  const valueWidth = measuredWidth(ctx, values)
  const nameWidth = Math.min(names, chart.width * NAME_COLUMN_SHARE)
  return { ...arrowPadding(nameWidth, valueWidth, head), nameWidth }
}

// share は左右の余白が0で x 軸が 0〜100 なので、部分の幅は `chart.width` と割合だけから決まる。`beforeLayout` と描く時で同じ位置になる。
function shareRows(
  chart: ChartInstance,
): (ShareLabelPlace & { readonly text: string; readonly color: unknown })[] {
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const parts = chart.data.datasets.map((dataset) => {
    const percent = typeof dataset.data[0] === "number" ? dataset.data[0] : 0
    const text = `${dataset.label} ${sharePercentText(percent)}%`
    return { text, width: (chart.width * percent) / 100, textWidth: ctx.measureText(text).width }
  })
  ctx.restore()
  const places = shareLabelRows(parts, chart.width)
  return places.map((place, index) => ({
    ...place,
    text: parts[index]?.text ?? "",
    color: chart.data.datasets[index]?.backgroundColor,
  }))
}

// 幅が `maxWidth` を超えるときは、字を詰めて収める。
function drawNameInColumn(
  ctx: CanvasRenderingContext2D,
  text: string,
  right: number,
  y: number,
  maxWidth: number,
): void {
  ctx.textAlign = "right"
  ctx.textBaseline = "middle"
  ctx.fillText(text, right, y, maxWidth)
}

function drawPie(chart: ChartInstance, withValues: boolean): void {
  chart.getDatasetMeta(0).data.forEach(({ x, y, startAngle, endAngle, outerRadius }, index) => {
    const middle = (startAngle + endAngle) / 2
    const reach = outerRadius + LABEL_OFFSET
    const cosine = Math.cos(middle)
    const name = chart.data.labels[index] ?? ""
    drawText(
      chart.ctx,
      withValues ? barEndText(name, chart.data.datasets[0]?.data[index]) : name,
      x + cosine * reach,
      y + Math.sin(middle) * reach,
      cosine >= 0 ? "left" : "right",
      "middle",
    )
  })
}

function drawBarEnds(chart: ChartInstance): void {
  const horizontal = chart.options.indexAxis === "y"
  const emphasisColor = resolveColor(chart.canvas, "--ink-bright")
  const quietColor = Chart.defaults.color
  const groundColor = resolveColor(chart.canvas, "--ground")
  const withReferences = chartMarksOf(chart).references.length > 0
  chart.ctx.font = barValueFont()
  const placed = chart.data.datasets.flatMap((dataset, index) =>
    chart.getDatasetMeta(index).data.map((bar, point) => {
      const value = dataset.data[point]
      const text = barTextAt(chart, index, point, value)
      const named = hasSeriesName(chart, point)
      const place = barEndPlace(horizontal, value)
      const y = bar.y + place.dy
      const raw = textBox(chart.ctx, text, bar.x + place.dx, y, place)
      const by = horizontal ? 0 : shiftIntoArea(raw, chart.chartArea.left, chart.chartArea.right)
      const box = { ...raw, left: raw.left + by, right: raw.right + by }
      return { text, value, point, named, place, x: bar.x + place.dx + by, y, box }
    }),
  )
  // 系列名つきの字は間引かないので、重なるときは縦に離して読めるようにする
  const shifts = stackPinned(
    placed.map(({ box }) => box),
    placed.map(({ named }) => named),
    placed.map(({ place }) => (place.baseline === "top" ? 1 : -1)),
  )
  const labels = placed.map((label, at) => {
    const shift = shifts[at] ?? 0
    const { box } = label
    return {
      ...label,
      y: label.y + shift,
      box: { ...box, top: box.top + shift, bottom: box.bottom + shift },
    }
  })
  const ranks = barLabelRanks(
    labels.map(({ value }) => value),
    labels.map(({ point }) => emphasizedAt(chart, point)),
  )
  const keeps = keepSeparated(
    labels.map(({ box }) => box),
    ranks,
    labels.map(({ named }) => named),
  )
  labels.forEach(({ text, point, place, x, y }, at) => {
    if (keeps[at] !== true) {
      return
    }
    if (withReferences) {
      // 基準線が値の字を横切るとき、字の周りを地の色で抜いて読めるようにする
      chart.ctx.strokeStyle = groundColor
      chart.ctx.lineWidth = VALUE_HALO_WIDTH
      chart.ctx.lineJoin = "round"
      chart.ctx.textAlign = place.align
      chart.ctx.textBaseline = place.baseline
      chart.ctx.strokeText(text, x, y)
    }
    chart.ctx.fillStyle = emphasizedAt(chart, point) ? emphasisColor : quietColor
    drawText(chart.ctx, text, x, y, place.align, place.baseline)
  })
}

function textBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  { align, baseline }: BarEndPlace,
): TextBox {
  const width = ctx.measureText(text).width
  const left = align === "left" ? x : align === "right" ? x - width : x - width / 2
  const top =
    baseline === "top" ? y : baseline === "bottom" ? y - NAME_ROW_STEP : y - NAME_ROW_STEP / 2
  return { left, right: left + width, top, bottom: top + NAME_ROW_STEP }
}

// 項目名の目盛りは Chart.js の軸が描く。列の幅は図の幅から決まるので、幅を知る plugin 側で省略記号つきの字に替える。
// arrow・span・share は項目名を自分で描く。
function truncateHorizontalNames(chart: ChartInstance): void {
  const mode = directLabelOptionOf(chart)?.mode
  const ticks = chart.options.scales?.["y"]?.ticks
  if (
    chart.config.type !== "bar" ||
    chart.options.indexAxis !== "y" ||
    mode === "arrow" ||
    mode === "span" ||
    mode === "share" ||
    ticks === undefined
  ) {
    return
  }
  const limit = chart.width * NAME_COLUMN_SHARE
  const { ctx } = chart
  ticks.callback = (_value, index) => {
    ctx.save()
    ctx.font = labelFont()
    const name = truncateToWidth(
      chart.data.labels[index] ?? "",
      (text) => ctx.measureText(text).width,
      limit,
    )
    ctx.restore()
    return name
  }
}

// 目盛りを組んだあとの範囲・刻み・軸の実寸で、負の値の字が収まるまで最小値を刻みの倍数で下げ、下げた分の目盛りを足す。
// 範囲を設定が固定している図（`ChartGrid`）は、`negativeLabelRoom` が設定の側で広げる。
function widenForNegativeLabels(chart: ChartInstance, scale: ValueScale): void {
  const horizontal = chart.options.indexAxis === "y"
  const axisId = horizontal ? "x" : "y"
  const [first, second] = scale.ticks
  if (
    chart.config.type !== "bar" ||
    scale.id !== axisId ||
    chart.options.scales?.[axisId]?.min !== undefined ||
    first === undefined ||
    second === undefined
  ) {
    return
  }
  const labelExtent = horizontal
    ? barEndTextWidth(chart)
    : stackedTextHeight(namedStackRows(firstValuesOf(chart), false))
  const step = second.value - first.value
  // 配置のたびに目盛りは元の範囲から組み直される一方 `scale.min` は前の回の値が残るので、起点は組み直した先頭の目盛りに取る。
  const min = minForNegativeLabels(
    { min: first.value, max: scale.max },
    step,
    Math.min(0, ...chart.data.datasets.flatMap(({ data }) => data.filter(isNumber))),
    labelExtent,
    horizontal ? scale.width : scale.height,
  )
  const added = Math.round((first.value - min) / step)
  scale.ticks.unshift(
    ...Array.from({ length: added }, (_, at) => ({
      value: Number((min + at * step).toPrecision(12)),
    })),
  )
  scale.min = min
}

function isNumber(value: unknown): value is number {
  return typeof value === "number"
}

type ValueScale = {
  readonly id: string
  min: number
  readonly max: number
  readonly ticks: { value: number }[]
  readonly width: number
  readonly height: number
}

// 系列名つきの字が付く先頭の項目の値（系列の順）。
function firstValuesOf(chart: ChartInstance): readonly unknown[] {
  return chart.data.datasets.map((dataset) => dataset.data[0])
}

function emphasizedAt(chart: ChartInstance, point: number): boolean {
  const option = chart.options.plugins["tsukumo-series"]
  return (
    typeof option === "object" &&
    option !== null &&
    "emphasis" in option &&
    Array.isArray(option.emphasis) &&
    option.emphasis.includes(point)
  )
}

function hasSeriesName(chart: ChartInstance, point: number): boolean {
  return chart.data.datasets.length >= 2 && point === 0
}

function barTextAt(chart: ChartInstance, series: number, point: number, value: unknown): string {
  const seriesName = hasSeriesName(chart, point) ? chart.data.datasets[series]?.label : undefined
  return seriesName === undefined ? barValueText(value) : barEndText(seriesName, value)
}

// 余白は `beforeLayout` で決めるので、描く前の字の幅を測る。
function barEndTextWidth(chart: ChartInstance): number {
  const texts = chart.data.datasets.flatMap((dataset, series) =>
    dataset.data.map((value, point) => barTextAt(chart, series, point, value)),
  )
  chart.ctx.save()
  chart.ctx.font = barValueFont()
  const width = widestText(chart.ctx, texts)
  chart.ctx.restore()
  return width
}

// 左右の字（項目名と値）が入る幅を測り、上限で頭打ちにする。
function slopePadding(chart: ChartInstance): { readonly left: number; readonly right: number } {
  const limit = Math.min(SLOPE_SIDE_PADDING, chart.width * SLOPE_SIDE_SHARE)
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const sideOf = (texts: readonly string[]): number =>
    Math.min(limit, widestText(ctx, texts) + LABEL_OFFSET)
  const { datasets } = chart.data
  const padding = {
    left: sideOf(datasets.map(({ label, data }) => slopeStartText(label, String(data[0])))),
    right: sideOf(datasets.map(({ label, data }) => slopeEndText(label, String(data[1])))),
  }
  ctx.restore()
  return padding
}

function slopeStartText(name: string, value: string): string {
  return `${name}  ${value}`
}

function slopeEndText(name: string, value: string): string {
  return `${value}  ${name}`
}

// `text` が `room` に収まらないときは、値を残して項目名を省略記号で切る。
function fittedSlopeText(
  ctx: CanvasRenderingContext2D,
  textOf: (name: string, value: string) => string,
  name: string,
  value: string,
  room: number,
): string {
  const width = (text: string): number => ctx.measureText(text).width
  return textOf(truncateToWidth(name, width, room - width(textOf("", value))), value)
}

function drawSlope(chart: ChartInstance): void {
  const rows = chart.data.datasets.flatMap((dataset, index) => {
    const [start, end] = chart.getDatasetMeta(index).data
    const [before, after] = dataset.data
    return start === undefined || end === undefined
      ? []
      : [{ name: dataset.label, start, end, before: String(before), after: String(after) }]
  })
  const startYs = spreadLabels(
    rows.map(({ start }) => start.y),
    LABEL_GAP,
  )
  const endYs = spreadLabels(
    rows.map(({ end }) => end.y),
    LABEL_GAP,
  )
  rows.forEach(({ name, start, end, before, after }, index) => {
    drawText(
      chart.ctx,
      fittedSlopeText(chart.ctx, slopeStartText, name, before, start.x - LABEL_OFFSET),
      start.x - LABEL_OFFSET,
      startYs[index] ?? start.y,
      "right",
      "middle",
    )
    drawText(
      chart.ctx,
      fittedSlopeText(chart.ctx, slopeEndText, name, after, chart.width - end.x - LABEL_OFFSET),
      end.x + LABEL_OFFSET,
      endYs[index] ?? end.y,
      "left",
      "middle",
    )
  })
}

function drawSpans(chart: ChartInstance): void {
  const scale = chart.scales["x"]
  const dataset = chart.data.datasets[0]
  if (scale === undefined || dataset === undefined) {
    return
  }
  const { overhang, nameWidth } = arrowExtent(chart, 0)
  const nameRight = chart.chartArea.left - overhang - NAME_COLUMN_GAP
  chart.getDatasetMeta(0).data.forEach(({ y }, row) => {
    drawNameInColumn(chart.ctx, chart.data.labels[row] ?? "", nameRight, y, nameWidth)
    const pair = dataset.data[row]
    if (!Array.isArray(pair)) {
      return
    }
    const [start, end] = pair
    if (typeof start !== "number" || typeof end !== "number") {
      return
    }
    const low = Math.min(start, end)
    const high = Math.max(start, end)
    drawText(
      chart.ctx,
      String(low),
      scale.getPixelForValue(low) - LABEL_OFFSET,
      y,
      "right",
      "middle",
    )
    drawText(
      chart.ctx,
      String(high),
      scale.getPixelForValue(high) + LABEL_OFFSET,
      y,
      "left",
      "middle",
    )
  })
}

function drawShare(chart: ChartInstance): void {
  const bar = chart.getDatasetMeta(0).data[0]
  if (bar === undefined) {
    return
  }
  const barBottom = bar.y + bar.height / 2
  const left = chart.chartArea.left
  const onFill = resolveColor(chart.canvas, "--ground")
  shareRows(chart).forEach(({ row, left: unitLeft, text, color }) => {
    if (row < 0) {
      chart.ctx.fillStyle = onFill
      drawText(chart.ctx, text, left + unitLeft, bar.y, "left", "middle")
      return
    }
    const y = barBottom + SHARE_ROW_GAP + row * SHARE_ROW_HEIGHT + SHARE_ROW_HEIGHT / 2
    chart.ctx.fillStyle = typeof color === "string" ? color : Chart.defaults.color
    chart.ctx.fillRect(left + unitLeft, y - SHARE_MARK_SIZE / 2, SHARE_MARK_SIZE, SHARE_MARK_SIZE)
    chart.ctx.fillStyle = Chart.defaults.color
    drawText(chart.ctx, text, left + unitLeft + SHARE_MARK_WIDTH, y, "left", "middle")
  })
}

function drawArrows(chart: ChartInstance, names: readonly string[]): void {
  const { ctx } = chart
  const scale = chart.scales["x"]
  const dataset = chart.data.datasets[0]
  if (scale === undefined || dataset === undefined) {
    return
  }
  const color =
    typeof dataset.backgroundColor === "string" ? dataset.backgroundColor : Chart.defaults.color
  const { overhang, nameWidth } = arrowExtent(chart, ARROW_HEAD)
  const nameRight = chart.chartArea.left - overhang - NAME_COLUMN_GAP
  chart.getDatasetMeta(0).data.forEach(({ y }, row) => {
    drawNameInColumn(ctx, chart.data.labels[row] ?? "", nameRight, y, nameWidth)
    const pair = dataset.data[row]
    if (!Array.isArray(pair)) {
      return
    }
    const [before, after] = pair
    if (typeof before !== "number" || typeof after !== "number") {
      return
    }
    const from = scale.getPixelForValue(before)
    const to = scale.getPixelForValue(after)
    const direction = to >= from ? 1 : -1
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(to + direction * ARROW_HEAD, y)
    ctx.lineTo(to - direction * 1, y - ARROW_HEAD)
    ctx.lineTo(to - direction * 1, y + ARROW_HEAD)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = Chart.defaults.color
    drawText(
      ctx,
      String(before),
      from - direction * LABEL_OFFSET,
      y,
      direction > 0 ? "right" : "left",
      "middle",
    )
    drawText(
      ctx,
      String(after),
      to + direction * (ARROW_HEAD + LABEL_OFFSET),
      y,
      direction > 0 ? "left" : "right",
      "middle",
    )
    if (row === 0) {
      drawSeriesNames(ctx, names, from, to, y - ARROW_HEAD - 4)
    }
  })
}

// 前後の系列名は1行目の矢印の両端の上に書く。端が近くて中央揃えだと重なるときは、外へ向けて離す。
function drawSeriesNames(
  ctx: CanvasRenderingContext2D,
  names: readonly string[],
  from: number,
  to: number,
  y: number,
): void {
  const first = names[0] ?? ""
  const second = names[1] ?? ""
  const needed = (ctx.measureText(first).width + ctx.measureText(second).width) / 2 + LABEL_OFFSET
  if (Math.abs(to - from) >= needed) {
    drawText(ctx, first, from, y, "center", "bottom")
    drawText(ctx, second, to, y, "center", "bottom")
    return
  }
  const firstIsLeft = from <= to
  drawText(ctx, first, from, y, firstIsLeft ? "right" : "left", "bottom")
  drawText(ctx, second, to, y, firstIsLeft ? "left" : "right", "bottom")
}
