import { describe, expect, it } from "vitest"

import { mapBoxOf } from "../../../../src/server/architecture-map/core/map-box.ts"
import { parseArchitectureMap } from "../../../../src/server/architecture-map/core/map-parse.ts"
import { mapViewOf } from "../../../../src/server/architecture-map/core/map-view.ts"
import type { ArchitectureMap } from "../../../../src/shared/architecture-map/architecture-map.ts"
import { sampleAcknowledgedMap, sampleMeasuredMap } from "../sample-map.ts"

function parsed(value: unknown): ArchitectureMap {
  const result = parseArchitectureMap(JSON.stringify(value))
  if (result.kind !== "map") {
    throw new Error("サンプルの地図が読めない")
  }
  return result.map
}

function middleBoxes(map: ArchitectureMap) {
  const outcome = mapViewOf(map, { kind: "level", level: 2 })
  if (outcome.kind !== "ready") {
    throw new Error("図が引けない")
  }
  return outcome.view
}

describe("承知した兆候と傾向", () => {
  it("欄の無い地図は今までどおり読め、図に承知も傾向も付かない", () => {
    const view = middleBoxes(parsed(sampleMeasuredMap()))

    expect(view.boxes.some((box) => box.acknowledged !== undefined)).toBe(false)
    expect(view.measures).not.toHaveProperty("trend")
  })

  it("承知した兆候は箱に付き、件数に数えない", () => {
    const view = middleBoxes(parsed(sampleAcknowledgedMap()))
    const store = view.boxes.find((box) => box.id === "server/store")

    expect(store?.acknowledged).toHaveLength(1)
    expect(store?.acknowledged?.[0]).toMatchObject({
      reason: "保管庫の形が固まるまでは動く",
      acknowledgedCount: 11,
    })
    expect(store?.signCount?.byKind["unstable-base"]).toBeUndefined()
    expect(view.measures?.signCountByKind["unstable-base"]).toBeUndefined()
  })

  it("傾向は欄のまま運ぶ", () => {
    const value = sampleAcknowledgedMap()
    const view = middleBoxes(parsed(value))

    expect(view.measures?.trend).toEqual(value.measures.trend)
  })

  it("承知の場所が今の ID に無い地図は読めない", () => {
    const value = sampleAcknowledgedMap()
    const bad = {
      ...value,
      measures: {
        ...value.measures,
        acknowledged: value.measures.acknowledged.map((sign) => ({ ...sign, boxes: ["gone"] })),
      },
    }

    expect(parseArchitectureMap(JSON.stringify(bad))).toMatchObject({
      kind: "unreadable",
      reason: "off-contract",
    })
  })

  it("承知した兆候だけのモジュールの map_box は件数0で、承知を1件返す", () => {
    const value = sampleAcknowledgedMap()
    const outcome = mapBoxOf(
      parsed({ ...value, measures: { ...value.measures, signs: [] } }),
      "server/store",
    )

    expect(outcome).toMatchObject({ kind: "box", signCount: { total: 0 }, signs: [] })
    expect(outcome.kind === "box" ? outcome.acknowledged : undefined).toHaveLength(1)
  })
})
