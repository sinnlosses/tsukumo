import { describe, expect, it } from "vitest"

import {
  estimatedBarStyle,
  estimatedLineStyle,
  estimatedPointsOf,
  estimatedTooltipLine,
} from "../../../../../src/browser/features/report/renderer/chart-estimated.ts"

const optionsOf = (points: readonly number[]) => ({
  plugins: { "tsukumo-estimated": { points } },
})

describe("見込みの棒", () => {
  const hatch = (color: string): string => `斜線:${color}`

  it.each([
    ["系列に1色", "青", ["青", "斜線:青", "斜線:青"]],
    ["項目ごとの色", ["赤", "灰", "青"], ["赤", "斜線:灰", "斜線:青"]],
  ])("%sなら、見込みの項目だけ同じ色の斜線と枠線にする", (_, color, fills) => {
    const style = estimatedBarStyle(
      { backgroundColor: color, borderColor: color },
      3,
      [1, 2],
      hatch,
    )

    expect(style.backgroundColor).toEqual(fills)
    expect(style.borderWidth.map((width) => width > 0)).toEqual([false, true, true])
  })
})

describe("見込みの折れ線", () => {
  it("どちらかの端が見込みの区間だけを破線にする", () => {
    const { borderDash } = estimatedLineStyle([2]).segment
    const dashed = [0, 1, 2, 3].map(
      (at) => borderDash({ p0DataIndex: at, p1DataIndex: at + 1 }) !== undefined,
    )

    expect(dashed).toEqual([false, true, true, false])
  })
})

describe("見込みの字", () => {
  it("設定に見込みの欄が無ければ位置は空", () => {
    expect(estimatedPointsOf({ plugins: {} })).toEqual([])
    expect(estimatedPointsOf(optionsOf([1]))).toEqual([1])
  })

  it("札の題の次の行は、見込みの項目にだけ出る", () => {
    const itemAt = (dataIndex: number) => ({ dataIndex, chart: { options: optionsOf([1]) } })

    expect(estimatedTooltipLine([itemAt(1)])).toBe("見込み")
    expect(estimatedTooltipLine([itemAt(0)])).toBeUndefined()
    expect(estimatedTooltipLine([])).toBeUndefined()
  })
})
