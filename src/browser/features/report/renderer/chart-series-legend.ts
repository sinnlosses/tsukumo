// 系列が2つ以上の棒の系列名（行が2つ以上の share は部分の名前）を、図の下の色の印つきの行に描き、その高さを返す。

import {
  markedRows,
  SHARE_MARK_SIZE,
  SHARE_MARK_WIDTH,
  type ShareLabelPlace,
} from "./chart-label-layout.ts"
import { drawText, labelFont, measuredWidth } from "./chart-line-end.ts"

const LEGEND_ROW_HEIGHT = 18
const LEGEND_TOP_GAP = 6

/** 凡例の行と、その上の目盛りの字との間が占める高さ。系列が1つなら 0。図の幅だけで決まるので、描く領域が決まる前に呼べる。 */
export function seriesLegendHeight(chart: ChartInstance): number {
  const rows = rowCountOf(legendPlaces(chart))
  return rows === 0 ? 0 : LEGEND_TOP_GAP + rows * LEGEND_ROW_HEIGHT
}

/**
 * `colorAt` は色の四角に使う項目の位置（項目ごとに色が違う系列の、どの色を見本にするか）。
 * 図の下端から `bottomReserve`（px）の上に置く。
 */
export function drawSeriesLegend(
  chart: ChartInstance,
  colorAt: number,
  bottomReserve: number,
): void {
  const { ctx } = chart
  const places = legendPlaces(chart)
  const top = chart.height - bottomReserve - rowCountOf(places) * LEGEND_ROW_HEIGHT
  ctx.save()
  ctx.font = labelFont()
  places.forEach(({ row, left }, index) => {
    const dataset = chart.data.datasets[index]
    const fill: unknown = dataset?.backgroundColor
    const color: unknown = Array.isArray(fill) ? fill[colorAt] : fill
    const y = top + (row + 0.5) * LEGEND_ROW_HEIGHT
    ctx.fillStyle = typeof color === "string" ? color : Chart.defaults.color
    ctx.fillRect(left, y - SHARE_MARK_SIZE / 2, SHARE_MARK_SIZE, SHARE_MARK_SIZE)
    ctx.fillStyle = Chart.defaults.color
    drawText(ctx, dataset?.label ?? "", left + SHARE_MARK_WIDTH, y, "left", "middle")
  })
  ctx.restore()
}

function rowCountOf(places: readonly ShareLabelPlace[]): number {
  return (places.at(-1)?.row ?? -1) + 1
}

function legendPlaces(chart: ChartInstance): readonly ShareLabelPlace[] {
  const { datasets } = chart.data
  return datasets.length < 2
    ? []
    : markedRows(
        datasets.map(({ label }) => measuredWidth(chart.ctx, [label ?? ""])),
        chart.width,
      )
}
