import { describe, expect, it } from "vitest"

import { gaugeLayoutOf } from "../../../../../src/browser/features/report/renderer/gauge-layout.ts"

const bullet = (
  rows: { value: number; target: number; bands: number[] }[],
  better: "up" | "down" | "" = "",
  targetName = "目標",
) =>
  gaugeLayoutOf({
    kind: "bullet",
    title: "架空の題",
    unit: "分",
    better,
    targetName,
    rows: rows.map((row, index) => ({
      label: `行${String(index)}`,
      value: row.value,
      target: row.target,
      bands: row.bands.map((upTo) => ({ upTo })),
    })),
  })

describe("gaugeLayoutOf", () => {
  it("bullet は目標の語つきの字を持ち、目標と値の字を端では内側へ寄せる", () => {
    const layout = bullet([{ value: 0, target: 10, bands: [10] }])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")

    expect(layout.rows[0]).toMatchObject({
      targetText: "目標 10",
      targetAnchor: "end",
      valueAnchor: "start",
    })
  })

  it.each([
    ["up", 80, 100, { kind: "verdict", verdict: "missed", gap: "−20" }],
    ["up", 120, 100, { kind: "verdict", verdict: "met", gap: "+20" }],
    ["down", 90, 100, { kind: "verdict", verdict: "met", gap: "−10" }],
    ["down", 100, 100, { kind: "verdict", verdict: "met", gap: "" }],
    ["up", 99.999, 100, { kind: "verdict", verdict: "missed", gap: "" }],
    ["up", 3.3, 5.45, { kind: "verdict", verdict: "missed", gap: "−2.15" }],
    ["", 80, 100, { kind: "none" }],
  ] as const)("better=%s の値 %d・目標 %d の達否の印", (better, value, target, verdict) => {
    const layout = bullet([{ value, target, bands: [target] }], better)
    if (layout.kind !== "bullet") throw new Error("bullet のはず")

    expect(layout.rows[0]?.verdict).toEqual(verdict)
  })

  it("目標の語は渡された名前を使い、長い名前は切る", () => {
    const targetTextOf = (targetName: string) => {
      const layout = bullet([{ value: 90, target: 100, bands: [100] }], "", targetName)
      return layout.kind === "bullet" ? layout.rows[0]?.targetText : undefined
    }

    expect(targetTextOf("上限")).toBe("上限 100")
    expect(targetTextOf("架空のとても長い目標の列の名前をさらに長くした")).toMatch(/… 100$/u)
  })

  it("値が区間の外でも軸が広がり、印は軸の内に収まる", () => {
    const layout = bullet([{ value: 15, target: 10, bands: [10] }])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")
    expect([layout.minText, layout.maxText]).toEqual(["0", "15"])
    const [row] = layout.rows
    expect(row?.valueAt).toBeCloseTo(layout.maxAt)
    expect(row?.bands[0]?.to).toBeLessThan(layout.maxAt)
  })

  it("区間が 1 つなら先頭の濃さで、軸の下端から上端までを塗る", () => {
    const layout = bullet([{ value: 4, target: 10, bands: [10] }])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")
    expect(layout.rows[0]?.bands).toMatchObject([
      { from: layout.minAt, to: layout.rows[0]?.targetAt, shade: 0 },
    ])
  })

  it("区間が複数なら濃いほうから薄いほうへ並ぶ", () => {
    const layout = bullet([{ value: 4, target: 10, bands: [10, 4, 7] }])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")
    expect(layout.rows[0]?.bands.map((band) => band.shade)).toEqual([0, 0.5, 1])
  })

  it("長い項目名は上限で切って「…」にし、短い名前はそのまま", () => {
    const layout = gaugeLayoutOf({
      kind: "bullet",
      title: "架空の題",
      unit: "分",
      better: "",
      targetName: "目標",
      rows: [
        {
          label: "丙の名前を少し長くした項目をさらに長くしたもの",
          value: 3,
          target: 8,
          bands: [{ upTo: 8 }],
        },
        { label: "甲", value: 3, target: 8, bands: [{ upTo: 8 }] },
      ],
    })
    if (layout.kind !== "bullet") throw new Error("bullet のはず")
    const [long, short] = layout.rows.map((row) => row.label)
    expect([...(long ?? "")]).toHaveLength(18)
    expect(long?.endsWith("…")).toBe(true)
    expect(short).toBe("甲")
  })

  it("bullet の量の名前は右端の下の別の行に置き、最大の目盛りは数だけにする", () => {
    const layout = bullet([{ value: 3, target: 10, bands: [10] }])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")

    expect(layout.maxText).toBe("10")
    expect(layout.unitName).toMatchObject({ text: "分", anchor: "end", at: layout.maxAt })
    expect(layout.unitName.y).toBeGreaterThan(layout.axisTextY)
    expect(layout.height).toBeGreaterThan(layout.unitName.y)
  })

  it("数直線の量の名前は軸の右端の下に置く", () => {
    const layout = gaugeLayoutOf({ kind: "numberLine", title: "題", unit: "分", values: [4, 31] })

    expect(layout.unitName).toMatchObject({ text: "分", anchor: "end", at: layout.maxAt })
  })

  it("行をまたいで軸を共有する", () => {
    const layout = bullet([
      { value: 3, target: 5, bands: [5] },
      { value: 30, target: 20, bands: [20] },
    ])
    if (layout.kind !== "bullet") throw new Error("bullet のはず")
    expect(layout.maxText).toBe("30")
  })

  it("数直線は最小と最大だけを札にし、1 点でも軸が潰れない", () => {
    const layout = gaugeLayoutOf({
      kind: "numberLine",
      title: "題",
      unit: "分",
      values: [4, 31, 12],
    })
    if (layout.kind !== "numberLine") throw new Error("numberLine のはず")
    expect(layout.points.map((point) => point.labelled)).toEqual([true, true, false])
    expect(layout.points.map((point) => point.anchor)).toEqual(["start", "end", "middle"])
    const single = gaugeLayoutOf({ kind: "numberLine", title: "題", unit: "分", values: [5] })
    if (single.kind !== "numberLine") throw new Error("numberLine のはず")
    expect(single.points[0]?.at).toBeGreaterThanOrEqual(single.minAt)
    expect(single.points[0]?.at).toBeLessThanOrEqual(single.maxAt)
  })
})
