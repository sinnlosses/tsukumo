import { describe, expect, it } from "vitest"

import { signEdgesOf } from "../../../../../src/browser/features/architecture-map/domain/map-sign-edge.ts"
import type { MapView } from "../../../../../src/shared/architecture-map/map-view.ts"

const VIEW: MapView = {
  level: 1,
  boxes: [
    {
      id: "a",
      title: "a",
      level: 1,
      external: false,
      hasChildren: false,
      paths: [],
      problems: [],
      couplings: [{ box: "b", coChanges: 4 }],
    },
  ],
  edges: [],
  intendedEdges: [],
  closedCount: 0,
  findings: [],
  cycleEdges: [{ from: "b", to: "a", count: 2 }],
}

describe("signEdgesOf", () => {
  it("輪のエッジと、指した箱の結合の相手へのエッジを返す", () => {
    expect(signEdgesOf(VIEW, "a")).toEqual([
      { from: "b", to: "a", kind: "cycle" },
      { from: "a", to: "b", kind: "coupling", label: "一緒に 4回" },
    ])
  })

  it("何も指していなければ輪のエッジだけ", () => {
    expect(signEdgesOf(VIEW)).toEqual([{ from: "b", to: "a", kind: "cycle" }])
  })
})
