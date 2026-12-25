// 系列が2つ以上の棒の系列名を、図の上端の色の印つきの行に描き、その高さを返す。

import { markedRows, SHARE_MARK_SIZE, SHARE_MARK_WIDTH } from "./chart-label-layout.ts"
import { drawText, labelFont, measuredWidth } from "./chart-line-end.ts"

const LEGEND_ROW_HEIGHT = 18

/** 凡例の行が占める高さ。系列が1つなら 0。図の幅だけで決まるので、描く領域が決まる前に呼べる。 */
export function seriesLegendHeight(chart: ChartInstance): number {
  const rows = legendPlaces(chart).reduce((most, { row }) => Math.max(most, row + 1), 0)
  return rows * LEGEND_ROW_HEIGHT
}

/** `colorAt` は色の四角に使う項目の位置（項目ごとに色が違う系列の、どの色を見本にするか）。 */
export function drawSeriesLegend(chart: ChartInstance, colorAt: number): void {
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  legendPlaces(chart).forEach(({ row, left }, index) => {
    const dataset = chart.data.datasets[index]
    const fill: unknown = dataset?.backgroundColor
    const color: unknown = Array.isArray(fill) ? fill[colorAt] : fill
    const y = row * LEGEND_ROW_HEIGHT + LEGEND_ROW_HEIGHT / 2
    ctx.fillStyle = typeof color === "string" ? color : Chart.defaults.color
    ctx.fillRect(left, y - SHARE_MARK_SIZE / 2, SHARE_MARK_SIZE, SHARE_MARK_SIZE)
    ctx.fillStyle = Chart.defaults.color
    drawText(ctx, dataset?.label ?? "", left + SHARE_MARK_WIDTH, y, "left", "middle")
  })
  ctx.restore()
}

function legendPlaces(chart: ChartInstance) {
  const { datasets } = chart.data
  return datasets.length < 2
    ? []
    : markedRows(
        datasets.map(({ label }) => measuredWidth(chart.ctx, [label ?? ""])),
        chart.width,
      )
}
