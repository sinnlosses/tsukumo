// 折れ線の線端に系列名と値の札を描く。系列が1つなら系列名は値の軸の題にあるので値だけを書く。基準線の名前とは縦に離して並べる。
// 字を描く・測る道具は directLabelPlugin と共有するので、循環の import にならないようここに置く。

import { z } from "zod"

import {
  barEndText,
  barValueFormatOf,
  LABEL_OFFSET,
  lineEndLabelLines,
  lineEndPadding,
  SERIES_SIDE_PADDING,
  spreadLabels,
} from "./chart-label-layout.ts"
import { drawReferences, referenceLabelsOf, referenceLinesOf } from "./chart-reference-mark.ts"

export const LABEL_GAP = 14
const FONT_SIZE = 12
const STRONG_WEIGHT = 600

export function labelFont(): string {
  return `${String(FONT_SIZE)}px ${Chart.defaults.font.family}`
}

export function strongLabelFont(): string {
  return `${String(STRONG_WEIGHT)} ${labelFont()}`
}

const valueScopeSchema = z.object({ values: z.array(z.number()) })

/** この図の値の字の作り方。格子の図は `options.plugins["tsukumo-value-scope"]` の全部の図の値で桁をそろえる。 */
export function chartValueFormatOf(chart: ChartInstance): (value: unknown) => string {
  const scope = valueScopeSchema.safeParse(chart.options.plugins["tsukumo-value-scope"])
  return barValueFormatOf(
    scope.success ? scope.data.values : chart.data.datasets.flatMap(({ data }) => data),
  )
}

export function widestText(ctx: CanvasRenderingContext2D, texts: readonly string[]): number {
  return Math.max(0, ...texts.map((text) => ctx.measureText(text).width))
}

export function measuredWidth(ctx: CanvasRenderingContext2D, texts: readonly string[]): number {
  ctx.save()
  ctx.font = labelFont()
  const width = widestText(ctx, texts)
  ctx.restore()
  return width
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  baseline: CanvasTextBaseline,
): void {
  ctx.textAlign = align
  ctx.textBaseline = baseline
  ctx.fillText(text, x, y)
}

export function drawLineEnds(chart: ChartInstance, withValues: boolean): void {
  const references = referenceLabelsOf(chart)
  const { ctx } = chart
  const ends = visibleEnds(chart, withValues).map((end) => ({
    ...end,
    lines: lineEndLabelLines(end.label, (text) => ctx.measureText(text).width, SERIES_SIDE_PADDING),
  }))
  const ys = spreadLabels(
    [...ends.map(({ point }) => point.y), ...references.map(({ y }) => y)],
    LABEL_GAP,
    [
      ...ends.map(({ lines }) => lines.length * LABEL_GAP),
      ...references.map(({ text }) => referenceLinesOf(ctx, text).length * LABEL_GAP),
    ],
  )
  ends.forEach(({ point, lines }, index) => {
    const top = (ys[index] ?? point.y) - ((lines.length - 1) * LABEL_GAP) / 2
    lines.forEach((line, row) => {
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
      ctx.fillText(
        line,
        point.x + LABEL_OFFSET,
        top + row * LABEL_GAP,
        SERIES_SIDE_PADDING - LABEL_OFFSET,
      )
    })
  })
  drawReferences(chart, references, ys.slice(ends.length))
}

/** 線端の札のための右の余白。折ったあとの行の幅を測って決める。札が無ければ 0。 */
export function lineEndSeriesPadding(chart: ChartInstance, withValues: boolean): number {
  const widths = lineEndLabels(chart, withValues).flatMap(({ label }) =>
    lineEndLabelLines(label, (line) => measuredWidth(chart.ctx, [line]), SERIES_SIDE_PADDING).map(
      (line) => measuredWidth(chart.ctx, [line]),
    ),
  )
  return lineEndPadding(widths, SERIES_SIDE_PADDING)
}

function visibleEnds(chart: ChartInstance, withValues: boolean) {
  return lineEndLabels(chart, withValues).flatMap(({ index, label }) => {
    const point = chart.getDatasetMeta(index).data.at(-1)
    return point === undefined ? [] : [{ point, label }]
  })
}

function lineEndLabels(
  chart: ChartInstance,
  withValues: boolean,
): readonly { readonly index: number; readonly label: string }[] {
  const { datasets } = chart.data
  const named = datasets.length >= 2
  if (!named && !withValues) {
    return []
  }
  const format = chartValueFormatOf(chart)
  return datasets.flatMap((dataset, index) => {
    if (!chart.isDatasetVisible(index)) {
      return []
    }
    const value = dataset.data.at(-1)
    if (!named) {
      return [{ index, label: format(value) }]
    }
    const name = dataset.label ?? ""
    return [{ index, label: withValues ? barEndText(name, value, format) : name }]
  })
}
