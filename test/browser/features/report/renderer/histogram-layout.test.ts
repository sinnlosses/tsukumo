import { describe, expect, it } from "vitest"

import { histogramLayoutOf } from "../../../../../src/browser/features/report/renderer/histogram-layout.ts"

const spec = (bins: [number, number, number][], median: number, min: number, max: number) => ({
  kind: "histogram" as const,
  title: "架空の題",
  unit: "分",
  bins: bins.map(([from, to, count]) => ({ from, to, count })),
  median,
  min,
  max,
})

describe("histogramLayoutOf", () => {
  it("階級が 1 つで幅が 0 でも棒に幅があり、中央値と範囲の字が出る", () => {
    const layout = histogramLayoutOf(spec([[7, 7, 25]], 7, 7, 7))
    expect(layout.bars).toHaveLength(1)
    expect(layout.bars[0]?.width).toBeGreaterThan(0)
    expect(layout.medianText).toBe("中央値 7")
    expect(layout.noteText).toBe("範囲 7〜7 ・ 最多の階級 25 件")
    expect(layout.boundaryTicks.map((tick) => tick.text)).toEqual(["7"])
  })

  it("件数の目盛りは最多以上まで刻み、境目の字は間引いて最後を残す", () => {
    const bins = Array.from({ length: 10 }, (_, at): [number, number, number] => [
      at,
      at + 1,
      at === 3 ? 13 : 1,
    ])
    const layout = histogramLayoutOf(spec(bins, 4, 0, 10))

    expect(layout.countTicks.map((tick) => tick.text)).toEqual(["0", "5", "10", "15"])
    expect(layout.boundaryTicks).toHaveLength(11)
    expect(layout.boundaryTicks.map((tick) => tick.text)).toEqual([
      "0",
      "",
      "",
      "3",
      "",
      "",
      "6",
      "",
      "",
      "",
      "10",
    ])
  })

  it("高い階級ほど棒が高く、棒は軸の内に収まる", () => {
    const layout = histogramLayoutOf(
      spec(
        [
          [0, 5, 2],
          [5, 10, 8],
        ],
        6,
        0,
        10,
      ),
    )
    expect(layout.bars[1]?.top).toBeLessThan(layout.bars[0]?.top ?? 0)
    for (const bar of layout.bars) {
      expect(bar.at).toBeGreaterThanOrEqual(layout.minAt)
      expect(bar.at + bar.width).toBeLessThanOrEqual(layout.maxAt)
    }
    expect(layout.noteText).toBe("範囲 0〜10 ・ 最多の階級 8 件")
  })

  it("量の名前は横軸の右端の下、件数は縦軸の上端の上の行に置き、目盛りの字には続けない", () => {
    const layout = histogramLayoutOf(spec([[0, 5, 2]], 3, 0, 5))

    expect(layout.countName).toMatchObject({ text: "件数", anchor: "start", at: layout.minAt })
    expect(layout.valueName).toMatchObject({ text: "分", anchor: "end", at: layout.maxAt })
    expect(layout.countName.y).toBeLessThan(Math.min(...layout.countTicks.map((tick) => tick.y)))
    expect(layout.valueName.y).toBeGreaterThan(layout.axisTextY)
    expect(layout.boundaryTicks.map((tick) => tick.text)).toEqual(["0", "5"])
  })
})
