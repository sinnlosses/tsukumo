import { describe, expect, it } from "vitest"

import { widenToReferences } from "../../../../../src/browser/features/report/renderer/chart-reference-mark.ts"

const chartOf = (type: string, indexAxis: string, value: number) => ({
  config: { type },
  options: {
    indexAxis,
    plugins: {
      "tsukumo-chart-marks": { references: [{ value, label: "架空の目標" }], annotations: [] },
    },
  },
})

describe("基準線に合わせた値の軸の広げ方", () => {
  it("縦棒は縦（y）の軸を広げ、横の軸は触らない", () => {
    const y = { id: "y", min: 0, max: 10 }
    const x = { id: "x", min: 0, max: 10 }
    widenToReferences(chartOf("bar", "x", 60), y)
    widenToReferences(chartOf("bar", "x", 60), x)
    expect(y).toEqual({ id: "y", min: 0, max: 60 })
    expect(x).toEqual({ id: "x", min: 0, max: 10 })
  })

  it("横棒は横（x）の軸を広げ、縦の軸は触らない", () => {
    const y = { id: "y", min: 0, max: 10 }
    const x = { id: "x", min: 0, max: 10 }
    widenToReferences(chartOf("bar", "y", 60), y)
    widenToReferences(chartOf("bar", "y", 60), x)
    expect(x).toEqual({ id: "x", min: 0, max: 60 })
    expect(y).toEqual({ id: "y", min: 0, max: 10 })
  })

  it("値が範囲の中なら広げない", () => {
    const y = { id: "y", min: 0, max: 10 }
    widenToReferences(chartOf("bar", "x", 5), y)
    expect(y).toEqual({ id: "y", min: 0, max: 10 })
  })
})
