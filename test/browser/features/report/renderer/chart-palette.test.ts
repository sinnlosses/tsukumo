import { describe, expect, it } from "vitest"

import {
  colorsForDataset,
  emphasisColorsForDataset,
  tonedColorsForDataset,
} from "../../../../../src/browser/features/report/renderer/chart-palette.ts"

const PALETTE = {
  series: ["#aa0001", "#aa0002"],
  other: "#000000",
  dimmedSeries: ["#550001", "#550002"],
  dimmedOther: "#111111",
  muted: "#777777",
  mutedParts: ["#777777", "#888888"],
  states: { ok: "#00aa01", warn: "#00aa02", ng: "#00aa03", info: "#00aa04" },
}

describe("colorsForDataset", () => {
  it("系列ごとにパレットの順で配り、使い切ったら other にする", () => {
    const colorOf = (index: number): unknown =>
      colorsForDataset({}, "bar", index, PALETTE)?.backgroundColor

    expect([colorOf(0), colorOf(1), colorOf(2)]).toEqual(["#aa0001", "#aa0002", "#000000"])
  })

  it("円はデータ点ごとに配る", () => {
    expect(colorsForDataset({ data: [1, 2, 3] }, "pie", 0, PALETTE)).toEqual({
      backgroundColor: ["#aa0001", "#aa0002", "#000000"],
      borderColor: ["#aa0001", "#aa0002", "#000000"],
    })
  })

  it("書き手が色を指定した系列は上書きしない", () => {
    expect(colorsForDataset({ backgroundColor: "red" }, "bar", 0, PALETTE)).toBeUndefined()
  })
})

describe("tonedColorsForDataset", () => {
  const tones = ["ok", "warn", "ng", "info", "none"] as const
  const colorOf = (index: number): unknown =>
    tonedColorsForDataset({ data: [20] }, index, PALETTE, { tones, axis: "series" })
      ?.backgroundColor

  it("系列（部分）ごとに同じ位置の語の状態の色にし、none は muted", () => {
    expect([0, 1, 2, 3, 4].map(colorOf)).toEqual([
      "#00aa01",
      "#00aa02",
      "#00aa03",
      "#00aa04",
      "#777777",
    ])
  })

  it("語の無い位置は muted", () => {
    expect(colorOf(5)).toBe("#888888")
  })

  it("share の灰の部分が並ぶときは、前から順に濃さを変え、使い切ったら先頭へ戻る", () => {
    const grayOf = (index: number): unknown =>
      tonedColorsForDataset({ data: [20] }, index, PALETTE, { tones: [], axis: "series" })
        ?.backgroundColor

    expect([0, 1, 2].map(grayOf)).toEqual(["#777777", "#888888", "#777777"])
  })

  it("bar は項目（データ点）ごとに同じ位置の語の状態の色にし、none は muted", () => {
    const colors = ["#00aa01", "#00aa02", "#00aa03", "#00aa04", "#777777"]
    expect(
      tonedColorsForDataset({ data: [1, 2, 3, 4, 5] }, 0, PALETTE, { tones, axis: "point" }),
    ).toEqual({ backgroundColor: colors, borderColor: colors })
  })

  it("書き手が色を指定した系列は上書きしない", () => {
    expect(
      tonedColorsForDataset({ borderColor: "red" }, 0, PALETTE, { tones, axis: "series" }),
    ).toBeUndefined()
  })
})

describe("emphasisColorsForDataset", () => {
  it("系列が1つの bar・pie は強調するデータ点だけ先頭の系列色で、ほかは muted", () => {
    expect(
      emphasisColorsForDataset({ data: [1, 2, 3] }, 0, PALETTE, {
        positions: [1],
        axis: "point",
        seriesCount: 1,
      }),
    ).toEqual({
      backgroundColor: ["#777777", "#aa0001", "#777777"],
      borderColor: ["#777777", "#aa0001", "#777777"],
    })
  })

  it("系列が2つの bar は、強調するデータ点を系列の色、ほかを同じ系列の暗い色にする", () => {
    const colorsOf = (index: number): unknown =>
      emphasisColorsForDataset({ data: [1, 2, 3] }, index, PALETTE, {
        positions: [1],
        axis: "point",
        seriesCount: 2,
      })?.backgroundColor

    expect([colorsOf(0), colorsOf(1)]).toEqual([
      ["#550001", "#aa0001", "#550001"],
      ["#550002", "#aa0002", "#550002"],
    ])
  })

  it("パレットを使い切った系列の bar は、強調するデータ点を other、ほかを dimmedOther にする", () => {
    expect(
      emphasisColorsForDataset({ data: [1, 2] }, 2, PALETTE, {
        positions: [0],
        axis: "point",
        seriesCount: 3,
      }),
    ).toEqual({
      backgroundColor: ["#000000", "#111111"],
      borderColor: ["#000000", "#111111"],
    })
  })

  const sliceColorsOf = (data: readonly number[]): unknown =>
    emphasisColorsForDataset(
      { data },
      0,
      { ...PALETTE, mutedParts: ["#777777", "#888888", "#999999"] },
      { positions: [1], axis: "slice", seriesCount: 1 },
    )?.backgroundColor

  it("pie の末尾の灰は、先頭の灰と同じ濃さになるときは別の濃さにする", () => {
    expect(sliceColorsOf([1, 2, 3, 4, 5])).toEqual([
      "#777777",
      "#aa0001",
      "#888888",
      "#999999",
      "#888888",
    ])
  })

  it("pie の値が 0 の部分は円に現れないので、濃さの順に数えない", () => {
    expect(sliceColorsOf([1, 2, 3, 0, 0, 4])).toMatchObject({ 2: "#888888", 5: "#999999" })
  })

  it("share は部分が2つ以上でも、強調する系列だけ先頭の系列色で、ほかの系列は muted", () => {
    const colorOf = (index: number): unknown =>
      emphasisColorsForDataset({ data: [50] }, index, PALETTE, {
        positions: [1],
        axis: "series",
        seriesCount: 2,
      })?.backgroundColor

    expect([colorOf(0), colorOf(1)]).toEqual(["#777777", "#aa0001"])
  })

  it("書き手が色を指定した系列は上書きしない", () => {
    expect(
      emphasisColorsForDataset({ backgroundColor: "red" }, 0, PALETTE, {
        positions: [0],
        axis: "series",
        seriesCount: 1,
      }),
    ).toBeUndefined()
  })
})
