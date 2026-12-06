import { sortBy } from "remeda"
import { describe, expect, it } from "vitest"

import {
  type SamplesLine,
  samplesLayoutOf,
} from "../../../../../src/browser/features/report/renderer/samples-layout.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"

type SamplesPart = Extract<A2uiReportComponent, { readonly component: "Samples" }>

/** 幅 390 の画で図が取る幅（px）と、点の直径（px）。 */
const NARROW_WIDTH = 346
const DOT_DIAMETER = 10

const STARTUP = [1.6, 1.7, 1.7, 1.8, 1.8, 1.8, 1.9, 2.0, 2.2, 2.6]

function part(values: readonly number[], target?: SamplesPart["target"]): SamplesPart {
  return {
    id: "sa",
    component: "Samples",
    title: "架空の計測",
    values: [...values],
    unit: "秒",
    label: "架空の待ち時間",
    ...(target === undefined ? {} : { target }),
    fold: "",
    aside: "",
  }
}

function tickValues(layout: ReturnType<typeof samplesLayoutOf>): readonly number[] {
  return layout.ticks.map((tick) => Number(tick.text))
}

function lineOf(layout: ReturnType<typeof samplesLayoutOf>, kind: SamplesLine["kind"]) {
  const line = layout.lines.find((candidate) => candidate.kind === kind)
  if (line === undefined) throw new Error(`${kind} の線が無い`)
  return line
}

function pointOf(layout: ReturnType<typeof samplesLayoutOf>, index: number) {
  const point = layout.points.find((candidate) => candidate.key === `point-${String(index)}`)
  if (point === undefined) throw new Error(`${String(index)} 番目の点が無い`)
  return point
}

/** 線が 2 本のとき、段が分かれ、下の段の線が上の段に入らない。 */
function expectSeparatedRows(lines: readonly SamplesLine[]) {
  const [upper, lower] = sortBy(lines, (line) => line.labelY)
  if (upper === undefined || lower === undefined) throw new Error("線が 2 本ない")
  expect(lower.labelY).toBeGreaterThan(upper.labelY)
  expect(lower.top).toBeGreaterThan(upper.labelY)
  return { upper, lower }
}

describe("samplesLayoutOf", () => {
  it("軸の範囲に値と目標の全部が入る", () => {
    const layout = samplesLayoutOf(part(STARTUP, { value: 1, label: "目標" }))
    const ticks = tickValues(layout)

    expect(ticks.at(0)).toBeLessThanOrEqual(1)
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(2.6)
    for (const point of layout.points) {
      expect(point.at).toBeGreaterThanOrEqual(layout.minAt)
      expect(point.at).toBeLessThanOrEqual(layout.maxAt)
    }
    expect(lineOf(layout, "target").at).toBeGreaterThanOrEqual(layout.minAt)
  })

  it.each([
    ["目標が値より上", [3, 4, 5], 12],
    ["目標が値より下", [120, 130, 150], 40],
  ])("%s でも目標は範囲に入る", (_, values, target) => {
    const layout = samplesLayoutOf(part(values, { value: target, label: "目標" }))
    const ticks = tickValues(layout)

    expect(ticks.at(0)).toBeLessThanOrEqual(Math.min(...values, target))
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values, target))
    const at = lineOf(layout, "target").at
    expect(at).toBeGreaterThanOrEqual(layout.minAt)
    expect(at).toBeLessThanOrEqual(layout.maxAt)
  })

  it.each([
    [STARTUP, 0.2],
    [[2, 4, 7], 1],
    [[0.012, 0.018, 0.031], 0.005],
    [[1200, 3400, 5100], 1000],
    [[-3, 0, 4], 2],
  ])("目盛りは 1・2・5 の 10 の冪倍の等しい刻みで並ぶ（%j）", (values, step) => {
    const ticks = tickValues(samplesLayoutOf(part(values)))

    expect(ticks.length).toBeGreaterThanOrEqual(3)
    expect(ticks.length).toBeLessThanOrEqual(8)
    for (const [index, tick] of ticks.entries()) {
      expect(tick).toBeCloseTo((ticks[0] ?? 0) + index * step, 9)
    }
  })

  it.each([
    ["奇数件", [3, 1, 7], "中央値 3 秒"],
    ["偶数件", [1, 3, 2, 10], "中央値 2.5 秒"],
  ])("%s の中央値を線のラベルに出す", (_, values, text) => {
    expect(lineOf(samplesLayoutOf(part(values)), "median").text).toBe(text)
  })

  it("目盛りは刻みの桁でそろえ、中央値と目標はその桁で表せなければ 1 桁足す", () => {
    const startup = samplesLayoutOf(part(STARTUP, { value: 1, label: "目標" }))
    const even = samplesLayoutOf(part([1, 1.5, 2, 3]))
    const integer = samplesLayoutOf(part([2, 4, 7]))

    expect(startup.ticks.map((tick) => tick.text)).toEqual(["1.0", "1.5", "2.0", "2.5", "3.0"])
    expect(lineOf(startup, "median").text).toBe("中央値 1.8 秒")
    expect(lineOf(startup, "target").text).toBe("目標 1.0 秒")
    expect(lineOf(even, "median").text).toBe("中央値 1.75 秒")
    expect(integer.ticks.map((tick) => tick.text)).toEqual(["2", "3", "4", "5", "6", "7"])
  })

  it("同じ値の点は別の段に縦に積む", () => {
    const layout = samplesLayoutOf(part([1.8, 1.6, 1.8, 1.8]))
    const same = [0, 2, 3].map((index) => pointOf(layout, index))

    expect(new Set(same.map((point) => point.at)).size).toBe(1)
    expect(new Set(same.map((point) => point.cy)).size).toBe(3)
  })

  it("点が重なるほど近い値も積み、離れた値は一番下の段に置く", () => {
    const layout = samplesLayoutOf(part([0, 0.1, 10]))
    const [low, near, far] = [0, 1, 2].map((index) => pointOf(layout, index))
    if (low === undefined || near === undefined || far === undefined) throw new Error("点が無い")

    expect((near.at - low.at) * NARROW_WIDTH).toBeLessThan(DOT_DIAMETER)
    expect(near.cy).toBeLessThan(low.cy)
    expect(far.cy).toBe(low.cy)
  })

  it("同じ値が多くても、積みの高さは軸から 130px を超えない", () => {
    const layout = samplesLayoutOf(part(Array.from({ length: 60 }, () => 5)))
    const top = Math.min(...layout.points.map((point) => point.cy)) - layout.dotRadius

    expect(new Set(layout.points.map((point) => point.cy)).size).toBe(60)
    expect(layout.baseline - top).toBeLessThanOrEqual(130)
  })

  it.each([[[5, 5, 5]], [[1.3, 1.3, 1.3]], [[0, 0, 0]]])(
    "全部同じ値（%j）でも軸に幅があり、値が軸の中央に来る",
    (values) => {
      const layout = samplesLayoutOf(part(values))

      expect(layout.maxAt).toBeGreaterThan(layout.minAt)
      for (const point of layout.points) {
        expect(point.at).toBeCloseTo((layout.minAt + layout.maxAt) / 2, 9)
      }
    },
  )

  it("線が 1 本ならラベルは 1 段で、右端の帯では線の左へ字を伸ばす", () => {
    const middle = samplesLayoutOf(part(STARTUP))
    const right = samplesLayoutOf(part([1, 9.9, 10, 10]))

    expect(middle.lines).toHaveLength(1)
    expect(lineOf(middle, "median").anchor).toBe("start")
    expect(lineOf(right, "median").anchor).toBe("end")
  })

  it("線が 2 本ならラベルの段を分け、下の段の字はもう一方の線から離れる向きに伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(
      samplesLayoutOf(part(STARTUP, { value: 1, label: "目標" })).lines,
    )

    expect([upper.kind, upper.anchor]).toEqual(["target", "start"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "start"])
    expect(lower.at).toBeGreaterThan(upper.at)
  })

  it("右の線が右端の帯にあれば、右の線を上の段に置き、どちらも左へ字を伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(
      samplesLayoutOf(part([2, 2.2, 2.4], { value: 3, label: "上限" })).lines,
    )

    expect([upper.kind, upper.anchor]).toEqual(["target", "end"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "end"])
    expect(lower.at).toBeLessThan(upper.at)
  })

  it("右の線が右端の帯・左の線が左端の帯にあれば、左の線の字は右へ伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(
      samplesLayoutOf(part([1, 1.2, 1.4], { value: 3, label: "上限" })).lines,
    )

    expect([upper.kind, upper.anchor]).toEqual(["target", "end"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "start"])
  })

  it("読み上げの文は点の数・中央値・目標を言う", () => {
    expect(samplesLayoutOf(part(STARTUP, { value: 1, label: "目標" })).description).toBe(
      "架空の待ち時間の計測値 10 点・中央値 1.8 秒・目標 1.0 秒",
    )
  })
})
