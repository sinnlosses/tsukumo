import { describe, expect, it } from "vitest"

import { changedMiddleTagsOf } from "../../../../../src/browser/features/architecture-map/domain/report-middle-tag.ts"
import type { ChangedFile } from "../../../../../src/shared/report/changed-file.ts"
import type { ReportMap } from "../../../../../src/shared/report/report-map.ts"

const mapOf = (files: ReportMap["files"], middles: ReportMap["middles"]): ReportMap => ({
  view: { level: 1, boxes: [], edges: [], intendedEdges: [], closedCount: 0, findings: [] },
  files,
  middles,
  drift: [],
})

const file = (path: string, change: ChangedFile["change"] = "modified"): ChangedFile => ({
  path,
  change,
})

const MIDDLES = ["m1", "m2", "m3", "m4"].map((id) => ({ id, title: `名前${id}` }))

describe("changedMiddleTagsOf", () => {
  it("4つ以上の中にまたがると、件数の多い順に3つまでの札と、超えた数 rest になる", () => {
    const paths = ["a1", "b1", "b2", "c1", "c2", "c3", "d1", "d2", "d3", "d4"]
    const owner = (path: string) => `m${"abcd".indexOf(path[0] ?? "") + 1}`
    const map = mapOf(
      paths.map((path) => ({ path, boxes: ["app", owner(path)] })),
      MIDDLES,
    )

    const result = changedMiddleTagsOf(
      map,
      paths.map((path) => file(path)),
    )

    expect(result.get("app")).toEqual({
      tags: [
        { id: "m4", title: "名前m4", count: { added: 0, other: 4 } },
        { id: "m3", title: "名前m3", count: { added: 0, other: 3 } },
        { id: "m2", title: "名前m2", count: { added: 0, other: 2 } },
      ],
      rest: 1,
    })
  })

  it("同数のときは middles の並び順になる", () => {
    const map = mapOf(
      [
        { path: "x", boxes: ["app", "m2"] },
        { path: "y", boxes: ["app", "m1"] },
      ],
      MIDDLES,
    )

    const tags = changedMiddleTagsOf(map, [file("x"), file("y")]).get("app")?.tags

    expect(tags?.map((tag) => tag.id)).toEqual(["m1", "m2"])
  })

  it("追加だけの中は added で数え、変更・削除は other に分ける", () => {
    const map = mapOf(
      [
        { path: "x", boxes: ["app", "m1"] },
        { path: "y", boxes: ["app", "m1"] },
        { path: "z", boxes: ["app", "m2"] },
      ],
      MIDDLES,
    )

    const tags = changedMiddleTagsOf(map, [
      file("x", "added"),
      file("y", "deleted"),
      file("z", "added"),
    ]).get("app")?.tags

    expect(tags).toEqual([
      { id: "m1", title: "名前m1", count: { added: 1, other: 1 } },
      { id: "m2", title: "名前m2", count: { added: 1, other: 0 } },
    ])
  })

  it("中を持たないファイルと、middles に無い箱は数えない", () => {
    const map = mapOf(
      [
        { path: "x", boxes: ["server"] },
        { path: "y", boxes: ["app", "unknown"] },
      ],
      MIDDLES,
    )

    expect(changedMiddleTagsOf(map, [file("x"), file("y")]).size).toBe(0)
  })
})
