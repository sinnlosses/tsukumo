import { describe, expect, it } from "vitest"

import {
  statLayoutOf,
  statRowsStacked,
} from "../../../../../src/browser/features/report/domain/stat-layout.ts"
import { statItem } from "../../../../fixture/report-markdown.ts"

describe("statLayoutOf", () => {
  it.each([
    ["up", "5", "8", "better"],
    ["up", "8", "5", "worse"],
    ["down", "8", "5", "better"],
    ["down", "5", "8", "worse"],
    ["up", "5", "5", "plain"],
    ["", "5", "8", "plain"],
    ["up", "約5", "8", "plain"],
  ] as const)("better=%s の前 %s → %s は %s", (better, before, value, tone) => {
    expect(statLayoutOf({ ...statItem, better, before, value }).beforeTone).toBe(tone)
  })

  it.each([
    ["up", "5", "8", "up", "better"],
    ["up", "8", "5", "down", "worse"],
    ["down", "8", "5", "down", "better"],
    ["", "5", "8", "up", "plain"],
    ["up", "約5", "8", "none", "plain"],
  ] as const)(
    "差の字があるとき better=%s の前 %s → %s は arrow=%s・tone=%s",
    (better, before, value, arrow, tone) => {
      expect(statLayoutOf({ ...statItem, better, before, value, change: "差" }).change).toEqual({
        kind: "change",
        arrow,
        tone,
      })
    },
  )

  it("差の字が空なら差の印の値を持たない", () => {
    expect(statLayoutOf({ ...statItem, better: "up", before: "5", value: "8" }).change).toEqual({
      kind: "none",
    })
  })

  it.each([
    ["up", "99.95%", "99.9%", "met"],
    ["down", "420ms", "500ms", "met"],
    ["up", "99.9%", "99.9%", "met"],
    ["down", "500ms", "500ms", "met"],
    ["up", "99.82%", "99.9%", "missed"],
    ["down", "1,200 件", "1,000 件", "missed"],
    ["up", "99.82%", "未定", "unknown"],
    ["down", "420ms", "0.5s", "unknown"],
    ["", "99.82%", "99.9%", "unknown"],
    ["up", "約99%", "99.9%", "unknown"],
  ] as const)("better=%s の %s は目標 %s に対して %s", (better, value, target, verdict) => {
    expect(statLayoutOf({ ...statItem, better, value, target }).target).toEqual({
      kind: "target",
      verdict,
    })
  })

  it("目標が空なら目標の行の値を持たない", () => {
    expect(statLayoutOf({ ...statItem, better: "up", value: "3" }).target).toEqual({
      kind: "none",
    })
  })

  it("折れ線は 3 点から出し、最大が上・最新の点が末尾になる", () => {
    const layout = statLayoutOf({ ...statItem, series: [1, 3, 2] })

    expect(layout.spark).toEqual({
      kind: "line",
      points: [
        { x: 1.5, y: 10.5 },
        { x: 24, y: 1.5 },
        { x: 46.5, y: 6 },
      ],
      last: { x: 46.5, y: 6 },
    })
  })

  it("折れ線は 2 点では出さず、全部同じ値なら中央に引く", () => {
    expect(statLayoutOf({ ...statItem, series: [1, 2] }).spark).toEqual({ kind: "none" })
    const flat = statLayoutOf({ ...statItem, series: [4, 4, 4] }).spark
    expect(flat.kind === "line" ? flat.points.map(({ y }) => y) : []).toEqual([6, 6, 6])
  })

  it("入れた点の数だけ折れ線の点が残る", () => {
    const series = [1, 5, 2, 8, 3]
    const spark = statLayoutOf({ ...statItem, series }).spark

    expect(spark.kind === "line" ? spark.points.length : 0).toBe(series.length)
  })

  it.each([
    ["1,234,567,890 件", 16],
    ["99.99%", 6],
    ["12.5 秒", 7],
    ["1,234,567 か所", 14],
    ["1,200 MB/s", 10],
    ["1,200 件増加", 8],
    ["数なし", 0],
  ] as const)("値 %s の数と単位の塊の幅は %s", (value, width) => {
    expect(statLayoutOf({ ...statItem, value }).valueWidth).toBe(width)
  })

  it.each([
    ["12.5 秒", "", false],
    ["1,234,567,890 件", "", true],
    ["8", "987,654,321 件", true],
    ["1,234,567 か所", "987,654 か所", true],
  ] as const)("値 %s・前の値 %s の列を広げるかは %s", (value, before, wide) => {
    expect(statLayoutOf({ ...statItem, value, before }).wide).toBe(wide)
  })

  it.each([
    [[[150, 200]], false],
    [
      [
        [150, 200],
        [230, 200],
      ],
      true,
    ],
    [[[150, 0]], false],
  ] as const)("必要な幅と内幅の組 %j で2行にするかは %s", (pairs, stacked) => {
    expect(statRowsStacked(pairs.map(([needed, available]) => ({ needed, available })))).toBe(
      stacked,
    )
  })

  it.each([
    ["3", "12", 25],
    ["12", "12", 100],
    ["13", "12", undefined],
    ["3", "0", undefined],
    ["3", "", undefined],
    ["約3", "12", undefined],
  ] as const)("帯は %s / %s で %s", (value, total, percent) => {
    expect(statLayoutOf({ ...statItem, value, total }).meter).toEqual(
      percent === undefined ? { kind: "none" } : { kind: "meter", percent },
    )
  })
})
