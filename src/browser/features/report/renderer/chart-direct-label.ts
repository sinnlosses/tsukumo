// Chart.js の凡例を出さない代わりに、系列名・項目名を線と棒の端に直接書く Chart.js の plugin。
// 系列が2つ以上の棒だけは、系列名を図の下の色の印つきの行にする。
// arrow・slope・span・share の種類と系列名は `options.plugins["tsukumo-direct-label"]` から読む。
// 折れ線・棒の基準線と点の注記も、系列名の札と重ならないよう同じ plugin で描く。

import { horizontalBarRowHeightOf } from "../domain/chart-config.ts"
import { axisTitleHeight, drawAxisTitle } from "./chart-axis-title.ts"
import { DIRECT_LABEL_PLUGIN_ID, directLabelOptionOf } from "./chart-direct-label-option.ts"
import { drawStageRates, rateColumnWidth, rateHeadingHeight } from "./chart-funnel.ts"
import {
  ARROW_HEAD,
  barEndPadding,
  barEndPlace,
  type BarEndPlace,
  barLabelRanks,
  horizontalBarsHeight,
  LABEL_OFFSET,
  minForNegativeLabels,
  nameColumnLimit,
  NAME_ROW_STEP,
  NAME_STACK_STEP,
  placeSeparated,
  lineEndPadding,
  NAME_ROW_PADDING,
  type Padding,
  SERIES_SIDE_PADDING,
  shiftIntoArea,
  spreadLabels,
  type TextBox,
  truncateToWidth,
  wrapToWidth,
} from "./chart-label-layout.ts"
import {
  chartValueFormatOf,
  drawLineEnds,
  drawText,
  labelFont,
  LABEL_GAP,
  lineEndSeriesPadding,
  strongLabelFont,
  widestText,
} from "./chart-line-end.ts"
import { arrowExtent, drawArrows, drawSpans } from "./chart-pair.ts"
import { drawPie, fitPieHeight, piePadding } from "./chart-pie.ts"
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
import { drawSeriesLegend, seriesLegendHeight } from "./chart-series-legend.ts"
import { drawShare, fitShareHeight, sharePadding } from "./chart-share.ts"
import { resolveColor } from "./theme-color.ts"

const VALUE_HALO_WIDTH = 5
const LIFT_STEPS = 2
const OMITTED_ROW_HEIGHT = 18
const SLOPE_SIDE_PADDING = 130
/** slope の左右の余白の上限（図の幅に対する割合）。狭い図でも線の区間を残す。 */
const SLOPE_SIDE_SHARE = 0.3

/** 値のラベルを省いた図の、そのときの図の大きさと省いた件数。この大きさの配置は、件数の行と字をずらす段の余白を取る。 */
const omittedLabels = new WeakMap<
  ChartInstance,
  { readonly size: string; readonly count: number }
>()

export const directLabelPlugin = {
  id: DIRECT_LABEL_PLUGIN_ID,
  beforeLayout: (chart: ChartInstance): void => {
    const padding = paddingFor(chart)
    chart.options.layout.padding = padding
    wrapHorizontalNames(chart, padding)
    if (directLabelOptionOf(chart)?.mode === "share") {
      fitShareHeight(chart, padding)
    } else if (chart.config.type === "pie") {
      fitPieHeight(chart, padding)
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
  // 省くかどうかは棒の位置が決まるまで分からないので、省きが出たら余白を取って配置をやり直す。
  afterUpdate: (chart: ChartInstance): void => {
    if (!hasBarEndLabels(chart)) {
      return
    }
    // 画面の図は棒が伸びる動きを持つので、伸びきった位置で数える
    const count = barEndLabels(chart, true).filter(({ offset }) => offset === undefined).length
    const reserved = hasOmittedRoom(chart)
    if (!reserved && count === 0) {
      return
    }
    omittedLabels.set(chart, { size: sizeOf(chart), count })
    if (!reserved) {
      chart.update()
    }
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
      drawPie(chart)
    } else if (chart.config.type === "line") {
      drawLineEnds(chart, option?.mode === "values")
      drawSeriesLegend(chart, 0, 0)
    } else if (chart.config.type === "bar") {
      drawBarReferences(chart)
      drawBarEnds(chart)
      drawStageRates(chart, (stage) => emphasizedAt(chart, stage))
      drawSeriesLegend(chart, firstEmphasized(chart) ?? 0, omittedRowHeight(chart))
    }
    drawAnnotations(chart, omittedRowHeight(chart) + seriesLegendHeight(chart))
    drawAxisTitle(chart)
    ctx.restore()
  },
}

/** 縦棒の図の、項目名が斜めになっているか、値の字を上へずらすか省いているか。 */
export function hasCrowdedBarText(chart: ChartInstance): boolean {
  return (
    chart.scales["x"]?.labelRotation !== 0 ||
    barEndLabels(chart, true).some(({ offset }) => offset !== 0)
  )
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
    return sharePadding(chart)
  }
  if (option?.mode === "slope") {
    return { ...none, ...slopePadding(chart) }
  }
  switch (chart.config.type) {
    case "pie":
      return piePadding(chart)
    case "line": {
      return {
        ...none,
        top: axisTitleHeight(chart) + annotationHeadroom(chart),
        bottom: seriesLegendHeight(chart),
        right: Math.max(
          lineEndSeriesPadding(chart, option?.mode === "values"),
          referenceRightPadding(chart),
        ),
      }
    }
    case "bar": {
      const horizontal = chart.options.indexAxis === "y"
      const base = barEndPadding(horizontal, barEndTextWidth(chart))
      const title = axisTitleHeight(chart)
      const bottom = seriesLegendHeight(chart) + omittedRowHeight(chart)
      const withNotes = horizontal
        ? {
            ...base,
            top: rateHeadingHeight(chart),
            right: base.right + rateColumnWidth(chart),
            bottom: title + bottom,
          }
        : {
            ...base,
            top: title + liftRoom(chart) + base.top,
            bottom: noteListPadding(chart) + bottom,
          }
      if (chartMarksOf(chart).references.length === 0) {
        return withNotes
      }
      return horizontal
        ? { ...withNotes, top: withNotes.top + barReferenceTopPadding(chart) }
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

// 棒の端の字の位置と、重なりを避ける縦のずれ（`offset` が無いものは省く）。`final` は棒が伸びきった位置で置く。
function barEndLabels(chart: ChartInstance, final: boolean) {
  const horizontal = chart.options.indexAxis === "y"
  chart.ctx.save()
  chart.ctx.font = strongLabelFont()
  const format = chartValueFormatOf(chart)
  const labels = chart.data.datasets.flatMap((dataset, index) =>
    chart.getDatasetMeta(index).data.map((bar, point) => {
      const value = dataset.data[point]
      const text = format(value)
      const place = barEndPlace(horizontal, value)
      const end = final ? bar.getProps(["x", "y"], true) : bar
      const y = end.y + place.dy
      const raw = textBox(chart.ctx, text, end.x + place.dx, y, place)
      const by = horizontal ? 0 : shiftIntoArea(raw, chart.chartArea.left, chart.chartArea.right)
      const box = { ...raw, left: raw.left + by, right: raw.right + by }
      return { text, value, point, place, x: end.x + place.dx + by, y, box }
    }),
  )
  chart.ctx.restore()
  const ranks = barLabelRanks(
    labels.map(({ value }) => value),
    labels.map(({ point }) => emphasizedAt(chart, point)),
  )
  const offsets = placeSeparated(
    labels.map(({ box }) => box),
    ranks,
    // 上へずらせるのは、棒の上に書く字（縦棒の正の値）だけ
    labels.map(({ place }) => (place.baseline === "bottom" ? LIFT_STEPS : 0)),
    chart.chartArea.top - NAME_ROW_PADDING - liftRoom(chart),
  )
  return labels.map((label, at) => ({ ...label, offset: offsets[at] }))
}

function drawBarEnds(chart: ChartInstance): void {
  const emphasisColor = resolveColor(chart.canvas, "--ink-bright")
  const quietColor = Chart.defaults.color
  const groundColor = resolveColor(chart.canvas, "--ground")
  const withReferences = chartMarksOf(chart).references.length > 0
  chart.ctx.font = strongLabelFont()
  barEndLabels(chart, false).forEach(({ text, point, place, x, y, offset }) => {
    if (offset === undefined) {
      return
    }
    if (withReferences || offset !== 0) {
      // 基準線や隣の棒に重なる字は、周りを地の色で抜いて読めるようにする
      chart.ctx.strokeStyle = groundColor
      chart.ctx.lineWidth = VALUE_HALO_WIDTH
      chart.ctx.lineJoin = "round"
      chart.ctx.textAlign = place.align
      chart.ctx.textBaseline = place.baseline
      chart.ctx.strokeText(text, x, y + offset)
    }
    chart.ctx.fillStyle = emphasizedAt(chart, point) ? emphasisColor : quietColor
    drawText(chart.ctx, text, x, y + offset, place.align, place.baseline)
  })
  const omitted = omittedLabels.get(chart)?.count ?? 0
  if (hasOmittedRoom(chart) && omitted > 0) {
    chart.ctx.font = labelFont()
    chart.ctx.fillStyle = quietColor
    drawText(
      chart.ctx,
      `値のラベル ${String(omitted)} 件を省略（棒に触れると読める）`,
      0,
      chart.height - OMITTED_ROW_HEIGHT / 2,
      "left",
      "middle",
    )
  }
}

function hasBarEndLabels(chart: ChartInstance): boolean {
  const mode = directLabelOptionOf(chart)?.mode
  return (
    chart.config.type === "bar" &&
    mode !== "arrow" &&
    mode !== "span" &&
    mode !== "share" &&
    mode !== "slope"
  )
}

function sizeOf(chart: ChartInstance): string {
  return `${String(chart.width)}x${String(chart.height)}`
}

function hasOmittedRoom(chart: ChartInstance): boolean {
  return omittedLabels.get(chart)?.size === sizeOf(chart)
}

function omittedRowHeight(chart: ChartInstance): number {
  return hasOmittedRoom(chart) ? OMITTED_ROW_HEIGHT : 0
}

// 値のラベルを省く縦棒の、字を上へずらす段の高さ。
function liftRoom(chart: ChartInstance): number {
  return chart.options.indexAxis !== "y" && hasOmittedRoom(chart) ? LIFT_STEPS * NAME_STACK_STEP : 0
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

// 項目名の目盛りは Chart.js の軸が描く。列の幅は図の幅から決まるので、幅を知る plugin 側で行に折り、
// 全部の行が入る高さを入れ物に入れる。arrow・span・share は項目名を自分で描く。
function wrapHorizontalNames(chart: ChartInstance, padding: Padding): void {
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
  const limit = nameColumnLimit(chart.width, padding.left + padding.right)
  const { ctx } = chart
  const linesOf = (name: string): string[] => {
    ctx.save()
    ctx.font = labelFont()
    const lines = wrapToWidth(name, (text) => ctx.measureText(text).width, limit)
    ctx.restore()
    return lines
  }
  ticks.callback = (_value, index) => linesOf(chart.data.labels[index] ?? "")
  const container = chart.canvas.parentElement
  if (container !== null) {
    // 起点は項目数と系列数から決める。広げたあとの入れ物の高さを起点にすると、幅が戻っても縮まない。
    const height = horizontalBarsHeight(
      chart.data.labels.map((name) => linesOf(name).length),
      horizontalBarRowHeightOf(
        chart.data.datasets.length,
        chartMarksOf(chart).annotations.length > 0,
      ),
    )
    // 省いた件数の行の高さは足さない。図の大きさが変わると `omittedLabels` の照合が外れ、配置が往復する
    const frame = padding.top + axisTitleHeight(chart) + seriesLegendHeight(chart)
    container.style.height = `${String(height + frame)}px`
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
  const labelExtent = horizontal ? barEndTextWidth(chart) : NAME_ROW_STEP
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

function emphasizedAt(chart: ChartInstance, point: number): boolean {
  return emphasisOf(chart).includes(point)
}

function firstEmphasized(chart: ChartInstance): number | undefined {
  return emphasisOf(chart).find(isNumber)
}

function emphasisOf(chart: ChartInstance): readonly unknown[] {
  const option = chart.options.plugins["tsukumo-series"]
  return typeof option === "object" &&
    option !== null &&
    "emphasis" in option &&
    Array.isArray(option.emphasis)
    ? option.emphasis
    : []
}

// 余白は `beforeLayout` で決めるので、描く前の字の幅を測る。
function barEndTextWidth(chart: ChartInstance): number {
  const format = chartValueFormatOf(chart)
  const texts = chart.data.datasets.flatMap((dataset) => dataset.data.map(format))
  chart.ctx.save()
  chart.ctx.font = strongLabelFont()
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
  const format = chartValueFormatOf(chart)
  const padding = {
    left: sideOf(datasets.map(({ label, data }) => slopeStartText(label, format(data[0])))),
    right: sideOf(datasets.map(({ label, data }) => slopeEndText(label, format(data[1])))),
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
  const format = chartValueFormatOf(chart)
  const rows = chart.data.datasets.flatMap((dataset, index) => {
    const [start, end] = chart.getDatasetMeta(index).data
    const [before, after] = dataset.data
    return start === undefined || end === undefined
      ? []
      : [{ name: dataset.label, start, end, before: format(before), after: format(after) }]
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
