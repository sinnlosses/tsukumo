// 値の軸の題（量の名前と単位）を値の軸の端に描き、そのために空ける高さを返す。
// 中身は `options.plugins["tsukumo-axis-title"]` から読む。
// 縦の軸は上端の上に左寄せ、横の軸は右端の下に右寄せで書く。

import { z } from "zod"

import { wrapToWidth } from "./chart-label-layout.ts"
import { drawText, labelFont, measuredWidth } from "./chart-line-end.ts"

const TITLE_ROW_HEIGHT = 16
/** 縦の軸の題と、軸の上端の目盛りの字との間。目盛りの字は軸の上端から約 10px はみ出す。 */
const VERTICAL_TITLE_GAP = 12

const axisTitleSchema = z.object({ text: z.string() })

/** 題の行が占める高さ。題が無ければ 0。図の幅だけで決まるので、描く領域が決まる前に呼べる。 */
export function axisTitleHeight(chart: ChartInstance): number {
  const rows = titleLinesOf(chart).length
  if (rows === 0) {
    return 0
  }
  return rows * TITLE_ROW_HEIGHT + (isHorizontal(chart) ? 0 : VERTICAL_TITLE_GAP)
}

export function drawAxisTitle(chart: ChartInstance): void {
  const lines = titleLinesOf(chart)
  const horizontal = isHorizontal(chart)
  const scale = chart.scales[horizontal ? "x" : "y"]
  if (lines.length === 0 || scale === undefined) {
    return
  }
  const { ctx } = chart
  // 軸の端は目盛りの字の分だけ図の端より内側へ寄ることがあるので、長い題は軸の端を越えて図の幅いっぱいまで使い、欠けさせない
  const width = measuredWidth(ctx, lines)
  const x = horizontal
    ? Math.max(scale.right, width)
    : Math.min(scale.left, Math.max(0, chart.width - width))
  const top = horizontal ? scale.bottom : 0
  ctx.save()
  ctx.font = labelFont()
  ctx.fillStyle = Chart.defaults.color
  lines.forEach((line, row) => {
    const y = top + (row + 0.5) * TITLE_ROW_HEIGHT
    drawText(ctx, line, x, y, horizontal ? "right" : "left", "middle")
  })
  ctx.restore()
}

function titleLinesOf(chart: ChartInstance): string[] {
  const parsed = axisTitleSchema.safeParse(chart.options.plugins["tsukumo-axis-title"])
  return parsed.success
    ? wrapToWidth(parsed.data.text, (line) => measuredWidth(chart.ctx, [line]), chart.width)
    : []
}

function isHorizontal(chart: ChartInstance): boolean {
  return chart.options.indexAxis === "y"
}
