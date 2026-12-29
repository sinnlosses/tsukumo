// funnel の、前の段から進んだ率の列を棒の右に描き、値の札と読み上げの字にも同じ率を添える。

import { z } from "zod"

import { NAME_ROW_PADDING, stageRateTexts } from "./chart-label-layout.ts"
import { drawText, labelFont, strongLabelFont, widestText } from "./chart-line-end.ts"
import { resolveColor } from "./theme-color.ts"

const RATE_HEADING = "前の段から"
/** 棒の端の値の字と率の列の間。 */
const RATE_COLUMN_GAP = 16

const funnelOptionsSchema = z.object({
  plugins: z.object({ "tsukumo-direct-label": z.object({ mode: z.literal("funnel") }) }),
})

type StageChart = {
  readonly options: unknown
  readonly data: { readonly datasets: readonly { readonly data: readonly unknown[] }[] }
}

/** 率の列のために、棒の端の値の字の右へ空ける幅。funnel でなければ 0。 */
export function rateColumnWidth(chart: ChartInstance): number {
  if (!isFunnel(chart.options)) {
    return 0
  }
  chart.ctx.save()
  chart.ctx.font = strongLabelFont()
  const width = widestText(
    chart.ctx,
    ratesOf(chart).flatMap((rate) => (rate === undefined ? [] : [rate])),
  )
  chart.ctx.restore()
  return RATE_COLUMN_GAP + width
}

/** 率の列の見出しの高さ。funnel でなければ 0。 */
export function rateHeadingHeight(chart: ChartInstance): number {
  return isFunnel(chart.options) ? NAME_ROW_PADDING : 0
}

/** 見出しは列より広いので、棒の上の空いた行を左へ伸ばして書く。 */
export function drawStageRates(
  chart: ChartInstance,
  isEmphasized: (stage: number) => boolean,
): void {
  if (!isFunnel(chart.options)) {
    return
  }
  const { ctx } = chart
  const right = chart.width
  ctx.save()
  ctx.font = labelFont()
  ctx.fillStyle = Chart.defaults.color
  drawText(ctx, RATE_HEADING, right, chart.chartArea.top - NAME_ROW_PADDING / 2, "right", "middle")
  const rates = ratesOf(chart)
  chart.getDatasetMeta(0).data.forEach(({ y }, stage) => {
    const rate = rates[stage]
    if (rate === undefined) {
      return
    }
    const emphasized = isEmphasized(stage)
    ctx.font = emphasized ? strongLabelFont() : labelFont()
    ctx.fillStyle = emphasized ? resolveColor(chart.canvas, "--ink-bright") : Chart.defaults.color
    drawText(ctx, rate, right, y, "right", "middle")
  })
  ctx.restore()
}

/** 段 `index` の「前の段から 45%」。funnel でない図と、率を持たない段は undefined。 */
export function stageRateLine(chart: StageChart, index: number): string | undefined {
  const rate = isFunnel(chart.options) ? ratesOf(chart)[index] : undefined
  return rate === undefined ? undefined : `${RATE_HEADING} ${rate}`
}

/** 値の札の、値の行の次の行。 */
export function stageRateTooltipLine(item: {
  readonly dataIndex: number
  readonly chart: StageChart
}): string | undefined {
  return stageRateLine(item.chart, item.dataIndex)
}

function isFunnel(options: unknown): boolean {
  return funnelOptionsSchema.safeParse(options).success
}

function ratesOf(chart: StageChart): readonly (string | undefined)[] {
  return stageRateTexts(chart.data.datasets[0]?.data ?? [])
}
