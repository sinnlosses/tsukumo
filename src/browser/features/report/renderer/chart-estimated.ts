// 見込みの項目の描き分け。棒は同じ色の斜線の塗りと枠線、折れ線は見込みの点に続く区間の破線にする。
// どの項目が見込みかは `options.plugins["tsukumo-estimated"]` から読む。

import { z } from "zod"

export const ESTIMATED_TEXT = "見込み"

const BAR_BORDER_WIDTH = 1.5
const LINE_DASH = [6, 4]
const HATCH_SIZE = 6
const HATCH_WIDTH = 2
/** 斜線の1枚を描く密度。高密度の画面でもにじまない。 */
const HATCH_PIXEL_RATIO = 3

export const ESTIMATED_MARK_WIDTH = 16
const MARK_HEIGHT = 10
const MARK_DASH = [4, 2]

const estimatedSchema = z.object({
  plugins: z.object({ "tsukumo-estimated": z.object({ points: z.array(z.number()) }) }),
})

type Colors = {
  readonly backgroundColor: string | readonly string[]
  readonly borderColor: string | readonly string[]
}

type SegmentContext = { readonly p0DataIndex: number; readonly p1DataIndex: number }

/** 見込みの項目の位置。`options` は Chart.js に渡した設定の `options`。無ければ空。 */
export function estimatedPointsOf(options: unknown): readonly number[] {
  const parsed = estimatedSchema.safeParse(options)
  return parsed.success ? parsed.data.plugins["tsukumo-estimated"].points : []
}

/** 見込みの棒だけ、塗りを `hatch`（同じ色の斜線）に替えて枠線を付ける系列の設定。 */
export function estimatedBarStyle<Fill>(
  { backgroundColor }: Colors,
  count: number,
  points: readonly number[],
  hatch: (color: string) => Fill,
): { readonly backgroundColor: readonly (string | Fill)[]; readonly borderWidth: number[] } {
  const positions = Array.from({ length: count }, (_, index) => index)
  const colorAt = (index: number): string =>
    typeof backgroundColor === "string" ? backgroundColor : (backgroundColor[index] ?? "")
  return {
    backgroundColor: positions.map((index) =>
      points.includes(index) ? hatch(colorAt(index)) : colorAt(index),
    ),
    borderWidth: positions.map((index) => (points.includes(index) ? BAR_BORDER_WIDTH : 0)),
  }
}

/** どちらかの端が見込みの区間を破線にする系列の設定。 */
export function estimatedLineStyle(points: readonly number[]): {
  readonly segment: { readonly borderDash: (context: SegmentContext) => number[] | undefined }
} {
  return {
    segment: {
      borderDash: ({ p0DataIndex, p1DataIndex }) =>
        points.includes(p0DataIndex) || points.includes(p1DataIndex) ? LINE_DASH : undefined,
    },
  }
}

/** `color` の斜線の塗り。地は透けたままにする。描けない環境では `color` の塗り。 */
export function hatchFill(color: string): CanvasPattern | string {
  const tile = document.createElement("canvas")
  tile.width = HATCH_SIZE * HATCH_PIXEL_RATIO
  tile.height = HATCH_SIZE * HATCH_PIXEL_RATIO
  const ctx = tile.getContext("2d")
  if (ctx === null) {
    return color
  }
  ctx.scale(HATCH_PIXEL_RATIO, HATCH_PIXEL_RATIO)
  ctx.strokeStyle = color
  ctx.lineWidth = HATCH_WIDTH
  // 隣の1枚とつながるよう、角を通る線も描く
  for (const shift of [-HATCH_SIZE, 0, HATCH_SIZE]) {
    ctx.beginPath()
    ctx.moveTo(shift - HATCH_SIZE, HATCH_SIZE * 2)
    ctx.lineTo(shift + HATCH_SIZE * 2, -HATCH_SIZE)
    ctx.stroke()
  }
  const pattern = ctx.createPattern(tile, "repeat")
  pattern?.setTransform(new DOMMatrix().scale(1 / HATCH_PIXEL_RATIO))
  return pattern ?? color
}

/** 凡例の「見込み」の印。棒は枠つきの斜線、折れ線は破線。`left` は左端、`y` は中央の高さ。 */
export function drawEstimatedMark(
  ctx: CanvasRenderingContext2D,
  chartType: string,
  color: string,
  left: number,
  y: number,
): void {
  ctx.save()
  ctx.strokeStyle = color
  if (chartType === "line") {
    ctx.lineWidth = HATCH_WIDTH
    ctx.setLineDash(MARK_DASH)
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(left + ESTIMATED_MARK_WIDTH, y)
    ctx.stroke()
  } else {
    ctx.fillStyle = hatchFill(color)
    const top = y - MARK_HEIGHT / 2
    ctx.fillRect(left, top, ESTIMATED_MARK_WIDTH, MARK_HEIGHT)
    ctx.strokeRect(left + 0.5, top + 0.5, ESTIMATED_MARK_WIDTH - 1, MARK_HEIGHT - 1)
  }
  ctx.restore()
}

/** 値の札の題の次の行。先頭の項目が見込みなら「見込み」。 */
export function estimatedTooltipLine(
  items: readonly {
    readonly dataIndex: number
    readonly chart: { readonly options: unknown }
  }[],
): string | undefined {
  const [first] = items
  return first !== undefined && estimatedPointsOf(first.chart.options).includes(first.dataIndex)
    ? ESTIMATED_TEXT
    : undefined
}
