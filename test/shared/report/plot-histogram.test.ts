import { describe, expect, it } from "vitest"

import { plotFormOf } from "../../../src/shared/report/figure-decision.ts"
import { plotBlockSchema } from "../../../src/shared/report/figure-grammar.ts"
import { plotHistogramOf } from "../../../src/shared/report/plot-histogram.ts"

const ROWS = 25

const plotOf = (values: readonly number[]) =>
  plotBlockSchema.parse({
    kind: "plot",
    question: "架空の題 3 件",
    data: [{ name: "分", type: "Q", values }],
    relation: "distribution",
  })

const histogramOf = (plot: ReturnType<typeof plotOf>) =>
  plotHistogramOf(plot, plotFormOf(plot, plot.form, "chart"))

/** 行が少なくても階級に分けられるよう、形を申告した図。 */
const declaredOf = (values: readonly number[]) =>
  histogramOf({ ...plotOf(values), form: "histogram" })

describe("plotHistogramOf", () => {
  it("全部同じ値なら階級は 1 つで、中央値と範囲が同じ値になる", () => {
    const spec = histogramOf(plotOf(Array.from({ length: ROWS }, () => 7)))
    expect(spec?.bins).toEqual([{ from: 7, to: 7, count: ROWS }])
    expect(spec?.median).toBe(7)
    expect([spec?.min, spec?.max]).toEqual([7, 7])
  })

  it("四分位範囲が 0 でも外れ値があれば範囲に含め、階級は 1 つ", () => {
    const spec = histogramOf(plotOf([...Array.from({ length: ROWS - 1 }, () => 7), 90]))
    expect(spec?.bins).toHaveLength(1)
    expect(spec?.max).toBe(90)
  })

  it("階級の個数の合計は値の個数で、階級数は 1〜20 に収まる", () => {
    const spec = histogramOf(plotOf(Array.from({ length: ROWS }, (_, i) => i * i)))
    const total = spec?.bins.reduce((sum, bin) => sum + bin.count, 0)
    expect(total).toBe(ROWS)
    expect(spec?.bins.length).toBeGreaterThan(1)
    expect(spec?.bins.length).toBeLessThanOrEqual(20)
    expect(spec?.median).toBe(144)
    expect([spec?.min, spec?.max]).toEqual([0, 576])
  })

  it("階級の境目は切りのよい値に乗り、値の範囲を覆う", () => {
    const spec = declaredOf([1, 1.2, 1.3, 2, 2.1, 2.2, 2.3, 3, 3.5, 5, 8, 1.1, 1.4, 2.5])
    const boundaries = [spec?.bins[0]?.from, ...(spec?.bins.map((bin) => bin.to) ?? [])]
    expect(boundaries).toEqual([0, 2, 4, 6, 8])
    expect(spec?.bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(14)
  })

  it("小数の刻みでも境目ちょうどの値は上の階級に数える", () => {
    const spec = declaredOf([0.1, 0.2, 0.2, 0.2, 0.3, 0.3, 0.3, 0.4])
    const counted = spec?.bins.map((bin) => [bin.from, bin.count])
    expect(counted).toEqual([
      [0.1, 1],
      [0.2, 3],
      [0.3, 4],
    ])
  })

  it("四分位範囲が 0 の 1 つの階級も、端は切りのよい値になる", () => {
    const spec = histogramOf(plotOf([1.3, ...Array.from({ length: ROWS }, () => 3.33), 7.7]))
    expect(spec?.bins).toEqual([{ from: 0, to: 10, count: ROWS + 2 }])
  })

  it("形がヒストグラムでなければ undefined", () => {
    const plot = plotOf([4, 31, 12])
    expect(histogramOf(plot)).toBeUndefined()
  })
})
