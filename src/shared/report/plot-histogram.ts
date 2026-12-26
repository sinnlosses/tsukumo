// 決定表がヒストグラムを返した `plot` を、描画側が読む入力へ写す。階級幅は申告に無いのでここで決める。

import { z } from "zod"

import { niceStep, roundedTick } from "../utils/nice-step.ts"
import type { PlotFormResolution } from "./figure-decision.ts"
import type { ReportPlot } from "./figure-grammar.ts"
import { quantileOf } from "./plot-quantile.ts"

/** 階級の数の上限。 */
const BINS_MAX = 20

type HistogramBin = {
  readonly from: number
  readonly to: number
  readonly count: number
}

export type HistogramSpec = {
  readonly kind: "histogram"
  readonly title: string
  readonly unit: string
  readonly bins: readonly HistogramBin[]
  readonly median: number
  readonly min: number
  readonly max: number
}

/** フェンスの JSON を読む形。 */
export const histogramSpecSchema = z.object({
  kind: z.literal("histogram"),
  title: z.string(),
  unit: z.string(),
  bins: z.array(z.object({ from: z.number(), to: z.number(), count: z.number() })).min(1),
  median: z.number(),
  min: z.number(),
  max: z.number(),
}) satisfies z.ZodType<HistogramSpec>

/**
 * 量の列を階級に分け、中央値と範囲を添える。
 * 階級幅は Freedman–Diaconis の規則（2 × 四分位範囲 × 個数の -1/3 乗）を 1・2・5 の 10 の冪倍に切り上げ、
 * 境目はその倍数に置く。階級数は 1〜20 に収める。
 * 四分位範囲が 0 なら階級は 1 つ（全部同じ値なら両端はその値）。写せない申告は表に落とすので `undefined`。
 */
export function plotHistogramOf(
  plot: ReportPlot,
  resolution: PlotFormResolution,
): HistogramSpec | undefined {
  if (resolution.form !== "histogram") return undefined
  const channels = resolution.decision.encoding.map((entry) => entry.channel)
  const quantityColumns = plot.data.filter((_, index) => channels[index] === "y")
  const [column] = quantityColumns
  if (column === undefined || quantityColumns.length !== 1) return undefined
  const values = column.values.filter((value): value is number => typeof value === "number")
  if (values.length !== column.values.length || values.length === 0) return undefined
  const sorted = values.toSorted((a, b) => a - b)
  const min = sorted[0] ?? 0
  const max = sorted[sorted.length - 1] ?? min
  return {
    kind: "histogram",
    title: plot.question,
    unit: column.name,
    bins: binsOf(sorted, min, max),
    median: quantileOf(sorted, 0.5),
    min,
    max,
  }
}

function binsOf(sorted: readonly number[], min: number, max: number): readonly HistogramBin[] {
  const iqr = quantileOf(sorted, 0.75) - quantileOf(sorted, 0.25)
  const range = max - min
  if (range === 0) return [{ from: min, to: max, count: sorted.length }]
  const width = iqr === 0 ? range : 2 * iqr * Math.pow(sorted.length, -1 / 3)
  const boundaries = boundariesOf(min, max, niceStep(Math.max(width, range / BINS_MAX)))
  // 四分位範囲が 0 のときは、切りのよい値に広げた両端だけの1階級にする
  const edges =
    iqr === 0 ? [boundaries[0] ?? min, boundaries[boundaries.length - 1] ?? max] : boundaries
  const last = edges.length - 2
  return edges.slice(0, -1).map((from, index) => {
    const to = edges[index + 1] ?? max
    return {
      from,
      to,
      // 境目ちょうどの値は上の階級。最後の階級だけ上の端を含む
      count: sorted.filter((value) => value >= from && (index === last || value < to)).length,
    }
  })
}

/** `step` の倍数で `min`〜`max` を覆う境目。下の端を倍数に下げた分で上限を超えるときは、次の刻みにする。 */
function boundariesOf(min: number, max: number, step: number): readonly number[] {
  const first = Math.floor(roundedTick(min / step))
  const count = Math.max(1, Math.ceil(roundedTick(max / step)) - first)
  if (count > BINS_MAX) return boundariesOf(min, max, niceStep(step * 1.5))
  return Array.from({ length: count + 1 }, (_, index) => roundedTick((first + index) * step))
}
