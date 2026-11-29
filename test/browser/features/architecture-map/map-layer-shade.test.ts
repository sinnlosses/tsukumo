import { describe, expect, it } from "vitest"

import { shadeStepsOf } from "../../../../src/browser/features/architecture-map/map-layer-shade.ts"
import type { MapView, MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"

function box(id: string, extra: Partial<MapViewBox> = {}): MapViewBox {
  return {
    id,
    title: id,
    level: 1,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

function viewOf(boxes: readonly MapViewBox[]): MapView {
  return { level: 1, boxes: [...boxes], edges: [], intendedEdges: [], closedCount: 0, findings: [] }
}

function commits(id: string, commitCount: number): MapViewBox {
  return box(id, { changeFrequency: { commitCount } })
}

describe("shadeStepsOf", () => {
  it("変化は最大値の3分の2以上が3・3分の1以上が2・0より大きければ1・0は0", () => {
    const view = viewOf([
      commits("max", 9),
      commits("two-thirds", 6),
      commits("just-below-two-thirds", 5),
      commits("one-third", 3),
      commits("just-below-one-third", 2),
      commits("one", 1),
      commits("zero", 0),
    ])

    const steps = shadeStepsOf(view, "change")

    expect([...steps]).toEqual([
      ["max", 3],
      ["two-thirds", 3],
      ["just-below-two-thirds", 2],
      ["one-third", 2],
      ["just-below-one-third", 1],
      ["one", 1],
      ["zero", 0],
    ])
  })

  it("最大値が0の図では全部が0", () => {
    const steps = shadeStepsOf(viewOf([commits("a", 0), box("b")]), "change")

    expect([...steps.values()]).toEqual([0, 0])
  })

  it("adrs と changeFrequency の無いモジュールは量0", () => {
    const view = viewOf([box("none"), box("adr", { adrs: [{ path: "a.md", title: "題" }] })])

    expect(shadeStepsOf(view, "change").get("none")).toBe(0)
    expect(shadeStepsOf(view, "reason").get("none")).toBe(0)
    expect(shadeStepsOf(view, "reason").get("adr")).toBe(3)
  })

  it("構造は量を持たず、段の Map は空", () => {
    const view = viewOf([commits("a", 5)])

    expect(shadeStepsOf(view, "structure").size).toBe(0)
  })

  it("変化は、前回の閲覧との差分があるあいだ、その commits の数で段にする（30日の数は使わない）", () => {
    const view = viewOf([commits("busy", 100), commits("changed", 1), commits("quiet", 50)])

    const steps = shadeStepsOf(view, "change", {
      kind: "diff",
      commits: new Map([["changed", 4]]),
    })

    expect(steps.get("changed")).toBe(3)
    expect(steps.get("busy")).toBe(0)
    expect(steps.get("quiet")).toBe(0)
  })

  it("基準と比べられないときは30日の commits のまま", () => {
    const view = viewOf([commits("max", 9), commits("one", 1)])

    const steps = shadeStepsOf(view, "change", { kind: "incomparable", reason: "no-base" })

    expect(steps.get("max")).toBe(3)
    expect(steps.get("one")).toBe(1)
  })
})

describe("shadeStepsOf の兆候", () => {
  it("signCount の多い箱は3段・少ない箱は1段・無い箱は0段", () => {
    const view = viewOf([
      box("many", { signCount: { total: 6, byKind: { cycle: 6 } } }),
      box("few", { signCount: { total: 1, byKind: { cycle: 1 } } }),
      box("none"),
    ])

    const steps = shadeStepsOf(view, "sign")

    expect([...steps]).toEqual([
      ["many", 3],
      ["few", 1],
      ["none", 0],
    ])
  })
})
