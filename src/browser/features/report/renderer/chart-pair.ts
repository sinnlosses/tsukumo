// arrow と span の項目名・前後の数字・矢じりを描き、そのための左右の余白を決める。
// 字を描く・測る道具は directLabelPlugin と共有するので、循環の import にならないようここに置く。

import {
  ARROW_HEAD,
  arrowPadding,
  LABEL_OFFSET,
  NAME_COLUMN_GAP,
  NAME_COLUMN_SHARE,
} from "./chart-label-layout.ts"
import { chartValueFormatOf, drawText, measuredWidth } from "./chart-line-end.ts"

// 項目名と前後の数字の字の幅から、左右の余白を決める。`beforeLayout` でも呼ぶので、描く領域（`chartArea`）はまだ無く、読まない。
export function arrowExtent(chart: ChartInstance, head: number) {
  const { ctx } = chart
  const format = chartValueFormatOf(chart)
  const values = (chart.data.datasets[0]?.data ?? []).flatMap((pair) =>
    Array.isArray(pair) ? pair.filter((value) => typeof value === "number").map(format) : [],
  )
  const names = measuredWidth(ctx, chart.data.labels)
  const valueWidth = measuredWidth(ctx, values)
  const nameWidth = Math.min(names, chart.width * NAME_COLUMN_SHARE)
  return { ...arrowPadding(nameWidth, valueWidth, head), nameWidth }
}

export function drawSpans(chart: ChartInstance): void {
  const scale = chart.scales["x"]
  const dataset = chart.data.datasets[0]
  if (scale === undefined || dataset === undefined) {
    return
  }
  const { overhang, nameWidth } = arrowExtent(chart, 0)
  const format = chartValueFormatOf(chart)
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
      format(low),
      scale.getPixelForValue(low) - LABEL_OFFSET,
      y,
      "right",
      "middle",
    )
    drawText(
      chart.ctx,
      format(high),
      scale.getPixelForValue(high) + LABEL_OFFSET,
      y,
      "left",
      "middle",
    )
  })
}

export function drawArrows(chart: ChartInstance, names: readonly string[]): void {
  const { ctx } = chart
  const scale = chart.scales["x"]
  const dataset = chart.data.datasets[0]
  if (scale === undefined || dataset === undefined) {
    return
  }
  const color =
    typeof dataset.backgroundColor === "string" ? dataset.backgroundColor : Chart.defaults.color
  const { overhang, nameWidth } = arrowExtent(chart, ARROW_HEAD)
  const format = chartValueFormatOf(chart)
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
      format(before),
      from - direction * LABEL_OFFSET,
      y,
      direction > 0 ? "right" : "left",
      "middle",
    )
    drawText(
      ctx,
      format(after),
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
