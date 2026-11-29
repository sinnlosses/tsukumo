import { describe, expect, it } from "vitest"

import { mapBoxOf } from "../../../../src/server/architecture-map/core/map-box.ts"
import { parseArchitectureMap } from "../../../../src/server/architecture-map/core/map-parse.ts"
import { mapViewOf } from "../../../../src/server/architecture-map/core/map-view.ts"
import type { ArchitectureMap } from "../../../../src/shared/architecture-map/architecture-map.ts"
import type { MapView } from "../../../../src/shared/architecture-map/map-view.ts"
import { sampleMap } from "../sample-map.ts"

const window = {
  days: 30,
  start: "2026-10-30T00:00:00+09:00",
  end: "2026-11-29T00:00:00+09:00",
  commits: 100,
  complete: true,
}

const cycle = {
  kind: "cycle",
  boxes: ["app/ui", "app/view"],
  remedies: ["split-boundary"],
  edges: [
    { from: "app/ui", to: "app/view", count: 2 },
    { from: "app/view", to: "app/ui", count: 1 },
    { from: "app/ui", to: "app/view", count: 3 },
  ],
  commits: 5,
}
const coupling = {
  kind: "hidden-coupling",
  boxes: ["app/view", "server/store"],
  remedies: ["declare-contract"],
  coChanges: 7,
}
const gap = { kind: "reason-gap", boxes: ["app/ui"], remedies: ["link-adr"], commits: 4 }

function mapWith(measures?: { signs: readonly unknown[]; complete?: boolean }): ArchitectureMap {
  const raw = sampleMap()
  const value =
    measures === undefined
      ? raw
      : {
          ...raw,
          measures: {
            window: { ...window, complete: measures.complete ?? true },
            measured: ["cycle"],
            signs: measures.signs,
          },
        }
  const parsed = parseArchitectureMap(JSON.stringify(value))
  if (parsed.kind !== "map") {
    throw new Error("サンプルの地図が読めない")
  }
  return parsed.map
}

function viewOf(map: ArchitectureMap, level: 1 | 2 | 3): MapView {
  const outcome = mapViewOf(map, { kind: "level", level })
  if (outcome.kind !== "ready") {
    throw new Error("図が引けない")
  }
  return outcome.view
}

describe("図のビューの兆候", () => {
  it("欄の無い地図には measures も signCount も付かない", () => {
    const view = viewOf(mapWith(), 2)

    expect(view.measures).toBeUndefined()
    expect(view.cycleEdges).toBeUndefined()
    expect(view.boxes.every((box) => box.signCount === undefined)).toBe(true)
  })

  it("欄があって兆候が0件の地図は measures が付き、全部の件数が0で、欄の無い地図と区別できる", () => {
    const view = viewOf(mapWith({ signs: [] }), 2)

    expect(view.measures).toEqual({ complete: true, signCountByKind: {} })
    expect(view.boxes.map((box) => box.signCount)).toEqual(
      view.boxes.map(() => ({ total: 0, byKind: {} })),
    )
  })

  it("兆候1件は子孫を含む親に1回だけ数えられる", () => {
    const view = viewOf(mapWith({ signs: [gap] }), 1)

    expect(view.boxes.find((box) => box.id === "app")?.signCount).toEqual({
      total: 1,
      byKind: { "reason-gap": 1 },
    })
    expect(view.boxes.find((box) => box.id === "server")?.signCount?.total).toBe(0)
  })

  it("組の両端が同じ大のモジュールの子なら、その大のモジュールに1件", () => {
    const view = viewOf(mapWith({ signs: [cycle] }), 1)

    expect(view.measures?.signCountByKind).toEqual({ cycle: 1 })
    expect(view.boxes.find((box) => box.id === "app")?.signCount).toEqual({
      total: 1,
      byKind: { cycle: 1 },
    })
  })

  it("知らない種類は名前で件数に数えられ、根拠を運ばない", () => {
    const unknown = { kind: "future", boxes: ["app/ui"], remedies: ["new-remedy"], depth: 3 }
    const view = viewOf(mapWith({ signs: [unknown] }), 2)
    const box = view.boxes.find((candidate) => candidate.id === "app/ui")

    expect(box?.signCount).toEqual({ total: 1, byKind: { future: 1 } })
    expect(box?.signs).toEqual([
      { kind: "unknown", name: "future", boxes: ["app/ui"], remedies: ["new-remedy"] },
    ])
  })

  it("中の段のモジュールには根拠と相手が付き、大の段には付かない", () => {
    const map = mapWith({ signs: [coupling] })
    const medium = viewOf(map, 2).boxes.find((box) => box.id === "app/view")
    const large = viewOf(map, 1).boxes.find((box) => box.id === "app")

    expect(medium?.signs).toEqual([
      expect.objectContaining({ kind: "hidden-coupling", boxes: ["app/view", "server/store"] }),
    ])
    expect(medium?.couplings).toEqual([{ box: "server/store", coChanges: 7 }])
    expect(large?.signs).toBeUndefined()
    expect(large?.couplings).toBeUndefined()
  })

  it("輪のエッジを図の段の祖先に置き換え、同じ組を足し、両端が同じになったものは運ばない", () => {
    const map = mapWith({ signs: [cycle] })

    expect(viewOf(map, 2).cycleEdges).toEqual([
      { from: "app/ui", to: "app/view", count: 5 },
      { from: "app/view", to: "app/ui", count: 1 },
    ])
    expect(viewOf(map, 1).cycleEdges).toEqual([])
  })

  it("成果の兆候を祖先のモジュールに数え、outcomeSince は有るときだけ運ぶ", () => {
    const outcome = {
      kind: "outcome",
      boxes: ["app/ui"],
      remedies: ["investigate-cause"],
      tasks: 12,
      reworked: 9,
    }
    const view = viewOf(mapWith({ signs: [outcome] }), 1)

    expect(view.boxes.find((box) => box.id === "app")?.signCount).toEqual({
      total: 1,
      byKind: { outcome: 1 },
    })
    expect(view.measures).not.toHaveProperty("outcomeSince")
  })

  it("window.outcomeSince があれば図のビューへ運ぶ", () => {
    const raw = sampleMap()
    const parsed = parseArchitectureMap(
      JSON.stringify({
        ...raw,
        measures: {
          window: { ...window, outcomeSince: "2026-11-08T00:00:00+09:00" },
          measured: ["outcome"],
          signs: [],
        },
      }),
    )
    if (parsed.kind !== "map") {
      throw new Error("作った地図が読めなかった")
    }

    expect(viewOf(parsed.map, 2).measures?.outcomeSince).toBe("2026-11-08T00:00:00+09:00")
  })

  it("window.complete が false なら運ぶ", () => {
    expect(viewOf(mapWith({ signs: [], complete: false }), 2).measures).toEqual({
      complete: false,
      signCountByKind: {},
    })
  })
})

describe("map_box の兆候", () => {
  it("指したモジュールの件数・元の兆候・集計期間を返す", () => {
    const outcome = mapBoxOf(mapWith({ signs: [cycle, gap] }), "app")

    expect(outcome).toMatchObject({
      kind: "box",
      signCount: { total: 2, byKind: { cycle: 1, "reason-gap": 1 } },
      signs: [cycle, gap],
      window,
    })
  })

  it("兆候の無いモジュールは件数0で、欄の無い地図には足さない", () => {
    expect(mapBoxOf(mapWith({ signs: [gap] }), "server")).toMatchObject({
      signCount: { total: 0, byKind: {} },
      signs: [],
    })
    expect(mapBoxOf(mapWith(), "app")).not.toHaveProperty("signCount")
    expect(mapBoxOf(mapWith(), "app")).not.toHaveProperty("window")
  })
})
