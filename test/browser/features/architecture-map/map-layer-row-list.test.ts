import { describe, expect, it } from "vitest"

import { layerRowsOf } from "../../../../src/browser/features/architecture-map/map-layer-row-list.ts"
import type { MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"

function box(extra: Partial<MapViewBox> = {}): MapViewBox {
  return {
    id: "a",
    title: "画面",
    level: 1,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}

describe("layerRowsOf", () => {
  it("構造は空の並び", () => {
    expect(layerRowsOf(box({ summary: "見せる" }), "structure")).toEqual([])
  })

  it("理由は件数を主、記録の番号と題を従の行にする", () => {
    const adrs = [
      { path: "a.md", number: "0090", title: "レイヤー" },
      { path: "b.md", title: "番号なし" },
    ]

    expect(layerRowsOf(box({ adrs }), "reason")).toEqual([
      { text: "決定の記録 2件", emphasis: "main" },
      { text: "0090 レイヤー", emphasis: "sub" },
      { text: "番号なし", emphasis: "sub" },
    ])
  })

  it("理由で記録が無ければ「決定の記録なし」だけ", () => {
    expect(layerRowsOf(box(), "reason")).toEqual([{ text: "決定の記録なし", emphasis: "main" }])
    expect(layerRowsOf(box({ adrs: [] }), "reason")).toEqual([
      { text: "決定の記録なし", emphasis: "main" },
    ])
  })

  it("変化は commits を主、最終の日を従にする", () => {
    expect(
      layerRowsOf(
        box({ changeFrequency: { commitCount: 12, lastChangedOn: "2026-11-20" } }),
        "change",
      ),
    ).toEqual([
      { text: "12 commits", emphasis: "main" },
      { text: "最終 2026-11-20", emphasis: "sub" },
    ])
  })

  it("変化で最終更新が無ければ「最終 —」、欄が無ければ「集計の外」", () => {
    expect(layerRowsOf(box({ changeFrequency: { commitCount: 0 } }), "change")).toEqual([
      { text: "0 commits", emphasis: "main" },
      { text: "最終 —", emphasis: "sub" },
    ])
    expect(layerRowsOf(box(), "change")).toEqual([{ text: "集計の外", emphasis: "main" }])
  })
})
