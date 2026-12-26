// 円グラフの部分の字（名前と値）と値0の項目の行を描き、そのための余白と高さを決める。
// 字を描く・測る道具は directLabelPlugin と共有するので、循環の import にならないようここに置く。

import {
  barEndText,
  LABEL_OFFSET,
  type Padding,
  spreadLabels,
  truncateToWidth,
  wrapItems,
} from "./chart-label-layout.ts"
import {
  chartValueFormatOf,
  drawText,
  LABEL_GAP,
  labelFont,
  measuredWidth,
} from "./chart-line-end.ts"

const PIE_SIDE_PADDING = 90
const PIE_VERTICAL_PADDING = 24
const PIE_MAX_HEIGHT = 320
const ZERO_HEAD = "値 0: "
const ZERO_BOTTOM_GAP = 4

/** 左右は円の周りの字の幅まで（上限あり）、下は値0の行の分を足す。 */
export function piePadding(chart: ChartInstance): Padding {
  const format = chartValueFormatOf(chart)
  const texts = partsOf(chart)
    .filter(({ value }) => value !== 0)
    .map(({ name, value }) => barEndText(name, value, format))
  const side = Math.min(PIE_SIDE_PADDING, measuredWidth(chart.ctx, texts) + LABEL_OFFSET)
  return {
    left: side,
    right: side,
    top: PIE_VERTICAL_PADDING,
    bottom: PIE_VERTICAL_PADDING + zeroLines(chart).length * LABEL_GAP,
  }
}

/** 入れ物の高さを、円の直径が図の幅で決まるときの高さに詰める。幅だけから決まるので、何度呼んでも同じ値になる。 */
export function fitPieHeight(chart: ChartInstance, { left, right, top, bottom }: Padding): void {
  const container = chart.canvas.parentElement
  if (container !== null) {
    const height = Math.min(PIE_MAX_HEIGHT, chart.width - left - right + top + bottom)
    container.style.height = `${String(height)}px`
  }
}

export function drawPie(chart: ChartInstance): void {
  const parts = partsOf(chart)
  const placed = chart.getDatasetMeta(0).data.flatMap((arc, index) => {
    const part = parts[index]
    if (part === undefined || part.value === 0) {
      return []
    }
    const middle = (arc.startAngle + arc.endAngle) / 2
    const reach = arc.outerRadius + LABEL_OFFSET
    const cosine = Math.cos(middle)
    return [
      {
        ...part,
        right: cosine >= 0,
        x: arc.x + cosine * reach,
        y: arc.y + Math.sin(middle) * reach,
      },
    ]
  })
  const format = chartValueFormatOf(chart)
  for (const right of [true, false]) {
    const side = placed.filter((label) => label.right === right)
    const ys = spreadLabels(
      side.map(({ y }) => y),
      LABEL_GAP,
    )
    side.forEach(({ name, value, x, y }, at) => {
      const room = right ? chart.width - x : x
      drawText(
        chart.ctx,
        fittedPartText(chart.ctx, name, value, room, format),
        x,
        ys[at] ?? y,
        right ? "left" : "right",
        "middle",
      )
    })
  }
  drawZeroLines(chart)
}

// `room` に収まらないときは、値を残して項目名を省略記号で切る。
function fittedPartText(
  ctx: CanvasRenderingContext2D,
  name: string,
  value: unknown,
  room: number,
  format: (value: unknown) => string,
): string {
  const width = (text: string): number => ctx.measureText(text).width
  const nameRoom = room - width(barEndText("", value, format))
  return barEndText(truncateToWidth(name, width, nameRoom), value, format)
}

function drawZeroLines(chart: ChartInstance): void {
  const lines = zeroLines(chart)
  lines.forEach((line, row) => {
    const y = chart.height - ZERO_BOTTOM_GAP - (lines.length - 1 - row) * LABEL_GAP
    drawText(chart.ctx, line, chart.width / 2, y, "center", "bottom")
  })
}

function zeroLines(chart: ChartInstance): readonly string[] {
  const names = partsOf(chart)
    .filter(({ value }) => value === 0)
    .map(({ name }) => name)
  if (names.length === 0) {
    return []
  }
  const { ctx } = chart
  ctx.save()
  ctx.font = labelFont()
  const lines = wrapItems(ZERO_HEAD, names, (text) => ctx.measureText(text).width, chart.width)
  ctx.restore()
  return lines
}

function partsOf(chart: ChartInstance) {
  return (chart.data.datasets[0]?.data ?? []).map((value, index) => ({
    name: chart.data.labels[index] ?? "",
    value,
  }))
}
