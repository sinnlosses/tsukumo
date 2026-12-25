import { sortBy } from "remeda"
import { describe, expect, it } from "vitest"

import { textWidth } from "../../../../../src/browser/features/report/domain/graph-fold-text.ts"
import {
  type SamplesLayout,
  type SamplesLineKind,
  samplesLayoutOf,
  type ValueAxisLine,
} from "../../../../../src/browser/features/report/renderer/samples-layout.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"

type SamplesPart = Extract<A2uiReportComponent, { readonly component: "Samples" }>

type Line = SamplesPart["target"][number]

/** 幅 390 の画で図が取る幅（px）と、点の直径（px）。 */
const NARROW_WIDTH = 346
const DOT_DIAMETER = 10

/** 札の字の大きさ（px）と、札の字を線から離す量（px）。 */
const FONT_SIZE = 13
const LABEL_OFFSET = 6

/** 線の名前の字の高さ（px）。 */
const LABEL_HEIGHT = 13

const STARTUP = [1.6, 1.7, 1.7, 1.8, 1.8, 1.8, 1.9, 2.0, 2.2, 2.6]

const GOAL = { value: 1, label: "目標" }

function part(
  values: readonly number[],
  target: readonly Line[],
  axis: SamplesPart["axis"],
  better: SamplesPart["better"] = "",
): SamplesPart {
  return {
    id: "sa",
    component: "Samples",
    title: "架空の計測",
    values: [...values],
    unit: "秒",
    label: "架空の待ち時間",
    axis,
    target: [...target],
    better,
    fold: "",
    aside: "",
  }
}

function valueLayout(
  values: readonly number[],
  target: readonly Line[] = [],
  better: SamplesPart["better"] = "",
) {
  const layout = samplesLayoutOf(part(values, target, "value", better))
  if (layout.axis !== "value") throw new Error("値の軸でない")
  return layout
}

function orderLayout(
  values: readonly number[],
  target: readonly Line[] = [],
  better: SamplesPart["better"] = "",
) {
  const layout = samplesLayoutOf(part(values, target, "order", better))
  if (layout.axis !== "order") throw new Error("測った順の軸でない")
  return layout
}

function tickValues(layout: ReturnType<typeof valueLayout>): readonly number[] {
  return layout.ticks.map((tick) => Number(tick.text.replaceAll(",", "")))
}

function lineOf<L extends { readonly kind: SamplesLineKind }>(
  layout: { readonly lines: readonly L[] },
  kind: SamplesLineKind,
): L {
  const line = layout.lines.find((candidate) => candidate.kind === kind)
  if (line === undefined) throw new Error(`${kind} の線が無い`)
  return line
}

function pointOf(layout: SamplesLayout, index: number) {
  const point = layout.points.find((candidate) => candidate.key === `point-${String(index)}`)
  if (point === undefined) throw new Error(`${String(index)} 番目の点が無い`)
  return point
}

/** 段が分かれ、下の段の線が上の段に入らない。 */
function expectSeparatedRows(lines: readonly ValueAxisLine[]) {
  const [upper, lower] = sortBy(lines, (line) => line.labelY)
  if (upper === undefined || lower === undefined) throw new Error("線が 2 本ない")
  expect(lower.labelY).toBeGreaterThan(upper.labelY)
  expect(lower.top).toBeGreaterThan(upper.labelY)
  return { upper, lower }
}

describe("samplesLayoutOf の値の軸", () => {
  it("軸の範囲に値と目標の全部が入る", () => {
    const layout = valueLayout(STARTUP, [GOAL])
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
    const layout = valueLayout(values, [{ value: target, label: "目標" }])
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
    const ticks = tickValues(valueLayout(values))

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
    expect(lineOf(valueLayout(values), "median").text).toBe(text)
  })

  it("目盛りは刻みの桁でそろえ、中央値と目標はその桁で表せなければ 1 桁足す", () => {
    const startup = valueLayout(STARTUP, [GOAL])
    const even = valueLayout([1, 1.5, 2, 3])
    const integer = valueLayout([2, 4, 7])

    expect(startup.ticks.map((tick) => tick.text)).toEqual(["1.0", "1.5", "2.0", "2.5", "3.0"])
    expect(lineOf(startup, "median").text).toBe("中央値 1.8 秒")
    expect(lineOf(startup, "target").text).toBe("目標 1.0 秒")
    expect(lineOf(even, "median").text).toBe("中央値 1.75 秒")
    expect(integer.ticks.map((tick) => tick.text)).toEqual(["2", "3", "4", "5", "6", "7"])
  })

  it("同じ値の点は別の段に縦に積む", () => {
    const layout = valueLayout([1.8, 1.6, 1.8, 1.8])
    const same = [0, 2, 3].map((index) => pointOf(layout, index))

    expect(new Set(same.map((point) => point.at)).size).toBe(1)
    expect(new Set(same.map((point) => point.cy)).size).toBe(3)
  })

  it("点が重なるほど近い値も積み、離れた値は一番下の段に置く", () => {
    const layout = valueLayout([0, 0.1, 10])
    const [low, near, far] = [0, 1, 2].map((index) => pointOf(layout, index))
    if (low === undefined || near === undefined || far === undefined) throw new Error("点が無い")

    expect((near.at - low.at) * NARROW_WIDTH).toBeLessThan(DOT_DIAMETER)
    expect(near.cy).toBeLessThan(low.cy)
    expect(far.cy).toBe(low.cy)
  })

  it("同じ値が多くても、積みの高さは軸から 130px を超えない", () => {
    const layout = valueLayout(Array.from({ length: 60 }, () => 5))
    const top = Math.min(...layout.points.map((point) => point.cy)) - layout.dotRadius

    expect(new Set(layout.points.map((point) => point.cy)).size).toBe(60)
    expect(layout.baseline - top).toBeLessThanOrEqual(130)
  })

  it.each([[[5, 5, 5]], [[1.3, 1.3, 1.3]], [[0, 0, 0]]])(
    "全部同じ値（%j）でも軸に幅があり、値が軸の中央に来る",
    (values) => {
      const layout = valueLayout(values)

      expect(layout.maxAt).toBeGreaterThan(layout.minAt)
      for (const point of layout.points) {
        expect(point.at).toBeCloseTo((layout.minAt + layout.maxAt) / 2, 9)
      }
    },
  )

  it("線が 1 本ならラベルは 1 段で、右端の帯では線の左へ字を伸ばす", () => {
    const middle = valueLayout(STARTUP)
    const right = valueLayout([1, 9.9, 10, 10])

    expect(middle.lines).toHaveLength(1)
    expect(lineOf(middle, "median").anchor).toBe("start")
    expect(lineOf(right, "median").anchor).toBe("end")
  })

  it("線が 2 本ならラベルの段を分け、下の段の字はもう一方の線から離れる向きに伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(valueLayout(STARTUP, [GOAL]).lines)

    expect([upper.kind, upper.anchor]).toEqual(["target", "start"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "start"])
    expect(lower.at).toBeGreaterThan(upper.at)
  })

  it("右の線が右端の帯にあれば、右の線を上の段に置いて左へ字を伸ばし、下の段も左へ収まれば左へ伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(
      valueLayout([2, 2.8, 2.9], [{ value: 3, label: "上限" }]).lines,
    )

    expect([upper.kind, upper.anchor]).toEqual(["target", "end"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "end"])
    expect(lower.at).toBeLessThan(upper.at)
  })

  it("右の線が右端の帯・左の線が左端の帯にあれば、左の線の字は右へ伸ばす", () => {
    const { upper, lower } = expectSeparatedRows(
      valueLayout([1, 1.2, 1.4], [{ value: 3, label: "上限" }]).lines,
    )

    expect([upper.kind, upper.anchor]).toEqual(["target", "end"])
    expect([lower.kind, lower.anchor]).toEqual(["median", "start"])
  })

  it("線が 3 本ならラベルを 3 段に分け、下の段の字は上の段の線と交わらない向きに伸ばす", () => {
    const lines = sortBy(
      valueLayout(STARTUP, [GOAL, { value: 2.5, label: "前回" }]).lines,
      (line) => line.labelY,
    )

    expect(lines.map((line) => line.kind)).toEqual(["target", "median", "secondTarget"])
    for (const [index, lower] of lines.entries()) {
      for (const upper of lines.slice(0, index)) {
        expect(lower.top).toBeGreaterThan(upper.labelY)
        if (lower.anchor === "start") expect(upper.at).toBeLessThan(lower.at)
        else expect(upper.at).toBeGreaterThan(lower.at)
      }
    }
  })

  it("右端の帯に線があれば、3 本でも下の段は左端の線を左へ収まるかぎり左へ伸ばす", () => {
    const lines = sortBy(
      valueLayout(
        [2, 2.8, 2.9],
        [
          { value: 3, label: "上限" },
          { value: 2.6, label: "前回" },
        ],
      ).lines,
      (line) => line.labelY,
    )

    expect(lines.map((line) => [line.kind, line.anchor])).toEqual([
      ["target", "end"],
      ["median", "end"],
      ["secondTarget", "end"],
    ])
  })

  it("値 3〜9・目標 8.5 の目標の札は、NARROW_FRAME で右端を越えない向きになる", () => {
    const layout = valueLayout([3, 4, 5, 6, 7, 8, 9], [{ value: 8.5, label: "架空の目標" }], "down")

    for (const line of layout.lines) {
      const width = textWidth(
        line.offText === "" ? line.text : `${line.text}・${line.offText}`,
        FONT_SIZE,
      )
      const right = line.at * NARROW_WIDTH + (line.anchor === "start" ? LABEL_OFFSET + width : 0)
      const left = line.at * NARROW_WIDTH - (line.anchor === "end" ? LABEL_OFFSET + width : 0)
      expect(right).toBeLessThanOrEqual(NARROW_WIDTH)
      expect(left).toBeGreaterThanOrEqual(0)
    }
  })

  it("-1000 を含む目盛りの端の字は器の内側に揃える", () => {
    const layout = valueLayout([-1000, -400, 600, 1000])
    const first = layout.ticks.at(0)
    const last = layout.ticks.at(-1)

    expect(first?.text).toBe("-1,000")
    expect(first?.anchor).toBe("start")
    expect(last?.anchor).toBe("end")
    expect(layout.ticks.slice(1, -1).every((tick) => tick.anchor === "middle")).toBe(true)
  })

  it("読み上げの文は点の数・中央値・目標を言う", () => {
    expect(valueLayout(STARTUP, [GOAL, { value: 2.5, label: "前回" }]).description).toBe(
      "架空の待ち時間の計測値 10 点・中央値 1.8 秒・目標 1.0 秒・前回 2.5 秒",
    )
  })
})

describe("samplesLayoutOf の測った順の軸", () => {
  const LATENCY = [180, 190, 175, 185, 320, 182, 178, 188, 184, 179]

  it("点を測った回の順に左から並べ、値が大きいほど上に置く", () => {
    const layout = orderLayout([3, 1, 2])
    const [first, second, third] = [0, 1, 2].map((index) => pointOf(layout, index))
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error("点が無い")
    }

    expect(first.at).toBeLessThan(second.at)
    expect(second.at).toBeLessThan(third.at)
    expect(first.cy).toBeLessThan(third.cy)
    expect(third.cy).toBeLessThan(second.cy)
  })

  it("中央値と目標の線は、同じ値の点と同じ高さの横線になる", () => {
    const layout = orderLayout(LATENCY, [{ value: 320, label: "上限" }])

    expect(lineOf(layout, "target").y).toBe(pointOf(layout, 4).cy)
    expect(lineOf(layout, "median").y).toBeGreaterThan(lineOf(layout, "target").y)
    expect(lineOf(layout, "median").text).toBe("中央値 183 秒")
  })

  it("近い 2 本の線の名前は、字の高さ以上離して上の線の名前を上に置く", () => {
    const layout = orderLayout(LATENCY, [
      { value: 200, label: "目標" },
      { value: 199, label: "前回" },
    ])
    const goal = lineOf(layout, "target")
    const previous = lineOf(layout, "secondTarget")

    expect(goal.y).toBeLessThan(previous.y)
    expect(previous.labelY - goal.labelY).toBeGreaterThanOrEqual(LABEL_HEIGHT)
  })

  it.each([[20], [60]])("%i 回でも、幅 390 の画で隣の回の点が重ならない", (count) => {
    const layout = orderLayout(
      Array.from({ length: count }, (_, index) => index % 7),
      [GOAL, { value: 2, label: "前回" }],
    )
    const plotWidth = NARROW_WIDTH - layout.tickColumnWidth - layout.labelColumnWidth

    expect(layout.dotRadius).toBeGreaterThan(0)
    expect((pointOf(layout, 1).at - pointOf(layout, 0).at) * plotWidth).toBeGreaterThan(
      layout.dotRadius * 2,
    )
  })

  it.each([
    [3, ["1", "2", "3"]],
    [8, ["1", "2", "3", "4", "5", "6", "7", "8"]],
    [21, ["5", "10", "15", "20"]],
  ])("%i 回の目盛りは等間隔", (count, texts) => {
    const layout = orderLayout(Array.from({ length: count }, (_, index) => index))

    expect(layout.runTicks.map((tick) => tick.text)).toEqual(texts)
  })
})

describe("samplesLayoutOf の外れた点", () => {
  const VALUES = [0.8, 1, 1.2, 0.9, 1.5]
  const offKeys = (layout: SamplesLayout) =>
    layout.points.filter((point) => point.offTarget).map((point) => point.key)

  it("better が down なら大きい点、up なら小さい点が外れ、目標と等しい点は外れない", () => {
    expect(offKeys(orderLayout(VALUES, [GOAL], "down"))).toEqual(["point-2", "point-4"])
    expect(offKeys(orderLayout(VALUES, [GOAL], "up"))).toEqual(["point-0", "point-3"])
    expect(offKeys(valueLayout(VALUES, [GOAL], "down")).toSorted()).toEqual(["point-2", "point-4"])
  })

  it("better を省くか目標が無ければ、どの点も外れず「外れ」の字も出ない", () => {
    expect(offKeys(valueLayout(VALUES, [GOAL]))).toEqual([])
    expect(offKeys(orderLayout(VALUES, [], "down"))).toEqual([])
    expect(valueLayout(VALUES, [GOAL]).lines.map((line) => line.offText)).toEqual(["", ""])
  })

  it("2 本目の線だけを越える点は外れない", () => {
    const layout = orderLayout(VALUES, [GOAL, { value: 1.4, label: "前回" }], "down")

    expect(offKeys(layout)).toEqual(["point-2", "point-4"])
  })

  it("値の軸では、目標の線の 1 本目に「外れ n 点」が付き、0 点なら付かない", () => {
    const off = valueLayout(VALUES, [GOAL], "down")
    const none = valueLayout(VALUES, [{ value: 2, label: "目標" }], "down")

    expect(lineOf(off, "target").offText).toBe("外れ 2 点")
    expect(lineOf(off, "median").offText).toBe("")
    expect(off.description).toContain("外れ 2 点")
    expect(lineOf(none, "target").offText).toBe("")
    expect(none.description).not.toContain("外れ")
  })

  it("測った順の軸では、外れた点に値の字が付き、外れた回が目盛りに入る", () => {
    const values = Array.from({ length: 20 }, (_, index) => ([4, 11, 17].includes(index) ? 3 : 1.8))
    const layout = orderLayout(values, [{ value: 2, label: "目標" }], "down")

    expect(layout.offLabels.map((label) => label.text)).toEqual(["3.0", "3.0", "3.0"])
    expect(layout.runTicks.filter((tick) => tick.offTarget).map((tick) => tick.text)).toEqual([
      "5",
      "12",
      "18",
    ])
    expect(layout.runTicks.map((tick) => tick.text)).toEqual([
      "2",
      "5",
      "8",
      "10",
      "12",
      "14",
      "16",
      "18",
      "20",
    ])
  })

  it("近い外れた回が続けば、先の回を残して後ろの回を目盛りに入れない", () => {
    const values = Array.from({ length: 60 }, (_, index) => (index === 9 || index === 10 ? 3 : 1))
    const layout = orderLayout(values, [{ value: 2, label: "目標" }], "down")

    expect(layout.runTicks.filter((tick) => tick.offTarget).map((tick) => tick.text)).toEqual([
      "10",
    ])
  })

  it("外れた点の値の字は、前の字と重なるときは反対側に置く", () => {
    const values = Array.from({ length: 60 }, (_, index) =>
      index === 40 ? 4 : index === 20 || index === 21 ? 3 : 1,
    )
    const layout = orderLayout(values, [{ value: 2, label: "目標" }], "down")
    const [first, second] = layout.offLabels

    expect(first?.y).toBeLessThan(pointOf(layout, 20).cy)
    expect(second?.y).toBeGreaterThan(pointOf(layout, 21).cy)
  })
})

describe("samplesLayoutOf の外れた点の値の字の重なり", () => {
  it("60 件の測った順の軸で、外れた点の値の字どうしが横に重ならない", () => {
    const values = Array.from({ length: 60 }, (_, index) => {
      const crowded = [127, 125, 117, 116, 126, 118]
      const edge = [120, 130, 112]
      return index >= 30 && index < 36
        ? (crowded[index - 30] ?? 100)
        : index >= 51 && index < 54
          ? (edge[index - 51] ?? 100)
          : index === 5
            ? 60
            : 100
    })
    const layout = orderLayout(values, [{ value: 110, label: "目標" }], "down")
    const plotWidth = NARROW_WIDTH - layout.tickColumnWidth - layout.labelColumnWidth
    const boxes = layout.offLabels.map((label) => ({
      y: label.y,
      x: label.at * plotWidth,
      width: textWidth(label.text, FONT_SIZE),
    }))

    expect(boxes.length).toBeGreaterThan(0)
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        const separated =
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= LABEL_HEIGHT
        expect(separated).toBe(true)
      }
    }
  })

  it("1500000000 を 1,500,000,000 と書く", () => {
    const layout = valueLayout([1_500_000_000, 1_000_000_000, 2_000_000_000])

    expect(layout.ticks.map((tick) => tick.text)).toContain("1,200,000,000")
    expect(lineOf(layout, "median").text).toBe("中央値 1,500,000,000 秒")
  })

  it("10 桁の値の目盛りは、字が横に重なる目盛りの字を描かない", () => {
    const layout = valueLayout([1_000_000_000, 2_000_000_000, 1_500_000_000])
    const shown = layout.ticks.filter((tick) => tick.labeled)

    expect(shown.length).toBeLessThan(layout.ticks.length)
    expect(layout.ticks.at(0)?.labeled).toBe(true)
    expect(layout.ticks.at(-1)?.labeled).toBe(true)
    const boxes = shown.map((tick) => {
      const width = textWidth(tick.text, FONT_SIZE)
      const x = tick.at * NARROW_WIDTH
      const left = tick.anchor === "start" ? x : tick.anchor === "end" ? x - width : x - width / 2
      return [left, left + width] as const
    })
    for (const [index, [, right]] of boxes.entries()) {
      expect(boxes[index + 1]?.[0] ?? Infinity).toBeGreaterThan(right)
    }
  })

  it("区切り無しで数を書いた名前も、区切り付きの値の字として照らす", () => {
    const layout = valueLayout([1000, 1500, 2000], [{ value: 1500, label: "目標 1500" }])

    expect(lineOf(layout, "target").text).toBe("目標 1500")
  })
})

describe("samplesLayoutOf の線の札", () => {
  const textOf = (label: string, value: number) =>
    lineOf(valueLayout(STARTUP, [{ value, label }]), "target").text

  it("label に値の字があれば、値と単位を足さない", () => {
    expect(textOf("目標 p95 200ms", 200)).toBe("目標 p95 200ms")
  })

  it("label の数が値の字の一部でしかなければ、値と単位を足す", () => {
    expect(textOf("目標 2000", 200)).toBe("目標 2000 200 秒")
  })
})
