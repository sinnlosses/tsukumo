// 系列が2つ以上の棒の系列名（行が2つ以上の share は部分の名前）と「見込み」の印を、図の下の印つきの行に描き、その高さを返す。

import {
  drawEstimatedMark,
  ESTIMATED_MARK_WIDTH,
  ESTIMATED_TEXT,
  estimatedPointsOf,
} from "./chart-estimated.ts"
import {
  markedRows,
  SHARE_MARK_SIZE,
  SHARE_MARK_WIDTH,
  type ShareLabelPlace,
} from "./chart-label-layout.ts"
import { drawText, labelFont, measuredWidth } from "./chart-line-end.ts"

const LEGEND_ROW_HEIGHT = 18
const LEGEND_TOP_GAP = 6
/** 「見込み」の印が、系列の色の四角より広い分。 */
const ESTIMATED_EXTRA_WIDTH = ESTIMATED_MARK_WIDTH - SHARE_MARK_SIZE

/** 凡例の行と、その上の目盛りの字との間が占める高さ。書く名前が無ければ 0。図の幅だけで決まるので、描く領域が決まる前に呼べる。 */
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
  const names = seriesNames(chart)
  const places = legendPlaces(chart)
  const top = chart.height - bottomReserve - rowCountOf(places) * LEGEND_ROW_HEIGHT
  ctx.save()
  ctx.font = labelFont()
  places.forEach(({ row, left }, index) => {
    const y = top + (row + 0.5) * LEGEND_ROW_HEIGHT
    const name = names[index]
    if (name === undefined) {
      drawEstimatedMark(ctx, chart.config.type, Chart.defaults.color, left, y)
      ctx.fillStyle = Chart.defaults.color
      drawText(
        ctx,
        ESTIMATED_TEXT,
        left + ESTIMATED_EXTRA_WIDTH + SHARE_MARK_WIDTH,
        y,
        "left",
        "middle",
      )
      return
    }
    // 見込みの棒は塗りが斜線になるので、系列の色は枠線の側から読む
    const line: unknown = chart.data.datasets[index]?.borderColor
    const color: unknown = Array.isArray(line) ? line[colorAt] : line
    ctx.fillStyle = typeof color === "string" ? color : Chart.defaults.color
    ctx.fillRect(left, y - SHARE_MARK_SIZE / 2, SHARE_MARK_SIZE, SHARE_MARK_SIZE)
    ctx.fillStyle = Chart.defaults.color
    drawText(ctx, name, left + SHARE_MARK_WIDTH, y, "left", "middle")
  })
  ctx.restore()
}

function rowCountOf(places: readonly ShareLabelPlace[]): number {
  return (places.at(-1)?.row ?? -1) + 1
}

/** 折れ線の系列名は線端に書くので、凡例に入れない。 */
function seriesNames(chart: ChartInstance): readonly string[] {
  const { datasets } = chart.data
  return chart.config.type === "bar" && datasets.length >= 2
    ? datasets.map(({ label }) => label ?? "")
    : []
}

/** 系列の順の位置のあとに、見込みの項目があれば「見込み」の位置を1つ足した並び。 */
function legendPlaces(chart: ChartInstance): readonly ShareLabelPlace[] {
  const widthOf = (text: string): number => measuredWidth(chart.ctx, [text])
  return markedRows(
    [
      ...seriesNames(chart).map(widthOf),
      ...(estimatedPointsOf(chart.options).length > 0
        ? [ESTIMATED_EXTRA_WIDTH + widthOf(ESTIMATED_TEXT)]
        : []),
    ],
    chart.width,
  )
}
