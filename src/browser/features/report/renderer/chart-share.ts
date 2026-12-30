// 割合の横棒（share）の余白と図の高さを決め、字を描く。
// 1行なら部分の名前と割合を棒の中か下に、2行以上なら行の名前を棒の上・割合を棒の中・部分の名前を図の下の凡例に書く。

import {
  SHARE_BAR_MARGIN,
  SHARE_BAR_THICKNESS,
  SHARE_ROW_BAR_THICKNESS,
} from "../domain/chart-share-height.ts"
import { isShareRows } from "./chart-direct-label-option.ts"
import {
  fitsInSharePart,
  NAME_LINE_HEIGHT,
  type Padding,
  SHARE_MARK_SIZE,
  SHARE_MARK_WIDTH,
  SHARE_ROW_NAME_GAP,
  type ShareLabelPlace,
  shareLabelRows,
  sharePercentText,
  type ShareRowLayout,
  shareRowLayoutOf,
  wrapToWidth,
} from "./chart-label-layout.ts"
import { drawText, labelFont } from "./chart-line-end.ts"
import { annotationHeadroom } from "./chart-reference-mark.ts"
import { drawSeriesLegend, seriesLegendHeight } from "./chart-series-legend.ts"
import { resolveColor } from "./theme-color.ts"

const LEGEND_ROW_HEIGHT = 18
const LEGEND_GAP = 8

export function sharePadding(chart: ChartInstance): Padding {
  if (isShareRows(chart)) {
    const { top, bottom } = rowLayoutOf(chart)
    return { left: 0, right: 0, top, bottom: bottom + seriesLegendHeight(chart) }
  }
  const rows = partLabels(chart).reduce((most, { row }) => Math.max(most, row + 1), 0)
  return {
    left: 0,
    right: 0,
    top: annotationHeadroom(chart),
    bottom: rows === 0 ? 0 : LEGEND_GAP + rows * LEGEND_ROW_HEIGHT,
  }
}

export function fitShareHeight(chart: ChartInstance, { top, bottom }: Padding): void {
  const container = chart.canvas.parentElement
  if (container === null) {
    return
  }
  const bars = isShareRows(chart)
    ? chart.data.labels.length * rowLayoutOf(chart).band
    : SHARE_BAR_MARGIN * 2 + SHARE_BAR_THICKNESS
  container.style.height = `${String(top + bars + bottom)}px`
}

export function drawShare(chart: ChartInstance): void {
  if (isShareRows(chart)) {
    drawRowNames(chart)
    drawRowPercents(chart)
    drawSeriesLegend(chart, 0, 0)
  } else {
    drawPartLabels(chart)
  }
}

function rowNameLines(chart: ChartInstance): readonly (readonly string[])[] {
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const lines = chart.data.labels.map((name) =>
    wrapToWidth(name, (text) => ctx.measureText(text).width, chart.width),
  )
  ctx.restore()
  return lines
}

function rowLayoutOf(chart: ChartInstance): ShareRowLayout {
  return shareRowLayoutOf(
    Math.max(...rowNameLines(chart).map((lines) => lines.length)),
    SHARE_ROW_BAR_THICKNESS,
    annotationHeadroom(chart),
  )
}

function drawRowNames(chart: ChartInstance): void {
  chart.ctx.fillStyle = Chart.defaults.color
  rowNameLines(chart).forEach((lines, row) => {
    const bar = chart.getDatasetMeta(0).data[row]
    if (bar === undefined) {
      return
    }
    const bottom = bar.y - bar.height / 2 - SHARE_ROW_NAME_GAP
    lines.forEach((line, at) => {
      const y = bottom - (lines.length - 1 - at) * NAME_LINE_HEIGHT
      drawText(chart.ctx, line, chart.chartArea.left, y, "left", "bottom")
    })
  })
}

// 部分に収まらない割合は書かない。値は重ねたときの札と読み上げの字で読める。
function drawRowPercents(chart: ChartInstance): void {
  const { ctx, chartArea } = chart
  const total = chartArea.right - chartArea.left
  ctx.fillStyle = resolveColor(chart.canvas, "--ground")
  chart.data.datasets.forEach(({ data }, part) => {
    chart.getDatasetMeta(part).data.forEach((bar, row) => {
      const width = (total * percentAt(data, row)) / 100
      const text = `${sharePercentText(percentAt(data, row))}%`
      if (fitsInSharePart(ctx.measureText(text).width, width)) {
        drawText(ctx, text, bar.x - width / 2, bar.y, "center", "middle")
      }
    })
  })
}

function percentAt(data: readonly unknown[], row: number): number {
  const value = data[row]
  return typeof value === "number" ? value : 0
}

// 左右の余白が0で x 軸が 0〜100 なので、部分の幅は `chart.width` と割合だけから決まる。`beforeLayout` と描く時で同じ位置になる。
function partLabels(
  chart: ChartInstance,
): (ShareLabelPlace & { readonly text: string; readonly color: unknown })[] {
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const parts = chart.data.datasets.map(({ label, data }) => {
    const percent = percentAt(data, 0)
    const text = `${label} ${sharePercentText(percent)}%`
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

function drawPartLabels(chart: ChartInstance): void {
  const bar = chart.getDatasetMeta(0).data[0]
  if (bar === undefined) {
    return
  }
  const barBottom = bar.y + bar.height / 2
  const left = chart.chartArea.left
  const onFill = resolveColor(chart.canvas, "--ground")
  partLabels(chart).forEach(({ row, left: unitLeft, text, color }) => {
    if (row < 0) {
      chart.ctx.fillStyle = onFill
      drawText(chart.ctx, text, left + unitLeft, bar.y, "left", "middle")
      return
    }
    const y = barBottom + LEGEND_GAP + row * LEGEND_ROW_HEIGHT + LEGEND_ROW_HEIGHT / 2
    chart.ctx.fillStyle = typeof color === "string" ? color : Chart.defaults.color
    chart.ctx.fillRect(left + unitLeft, y - SHARE_MARK_SIZE / 2, SHARE_MARK_SIZE, SHARE_MARK_SIZE)
    chart.ctx.fillStyle = Chart.defaults.color
    drawText(chart.ctx, text, left + unitLeft + SHARE_MARK_WIDTH, y, "left", "middle")
  })
}
