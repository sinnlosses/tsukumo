import { describe, expect, it } from "vitest"

import { layerRowsOf } from "../../../../../src/browser/features/architecture-map/domain/map-layer-row-list.ts"
import { shadeStepsOf } from "../../../../../src/browser/features/architecture-map/domain/map-layer-shade.ts"
import { signEdgesOf } from "../../../../../src/browser/features/architecture-map/domain/map-sign-edge.ts"
import type { MapView, MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"

const acknowledged: NonNullable<MapViewBox["acknowledged"]> = [
  {
    kind: "hidden-coupling",
    boxes: ["a", "b"],
    remedies: ["declare-contract"],
    coChanges: 4,
    reason: "架空の理由",
    acknowledgedCount: 4,
  },
]

function box(id: string, extra: Partial<MapViewBox> = {}): MapViewBox {
  return {
    id,
    title: id,
    level: 2,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

function viewOf(boxes: readonly MapViewBox[]): MapView {
  return { level: 2, boxes, edges: [], intendedEdges: [], closedCount: 0, findings: [] }
}

describe("承知した兆候は兆候のレイヤーの値に数えない", () => {
  it("濃淡は承知を除いた件数のまま", () => {
    const quiet = box("a", { signCount: { total: 0, byKind: {} }, acknowledged })
    const loud = box("b", { signCount: { total: 1, byKind: { cycle: 1 } } })

    expect([...shadeStepsOf(viewOf([quiet, loud]), "sign")]).toEqual([
      ["a", 0],
      ["b", 3],
    ])
  })

  it("2行目は、承知があっても兆候なし", () => {
    const withAck = box("a", { signCount: { total: 0, byKind: {} }, acknowledged })

    expect(layerRowsOf(withAck, "sign")).toEqual(
      layerRowsOf(box("a", { signCount: { total: 0, byKind: {} } }), "sign"),
    )
  })

  it("エッジの印は承知した隠れた結合を出さない", () => {
    const view = viewOf([box("a", { signCount: { total: 0, byKind: {} }, acknowledged }), box("b")])

    expect(signEdgesOf(view, "a")).toEqual([])
  })
})
