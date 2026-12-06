import { describe, expect, it } from "vitest"

import { layerRowsOf } from "../../../../../src/browser/features/architecture-map/domain/map-layer-row-list.ts"
import type { MapViewBox } from "../../../../../src/shared/architecture-map/map-view.ts"

describe("layerRowsOf の兆候", () => {
  it("件数を主、種類を「・」でつないだ行を従にし、同じ種類が2件以上なら件数をつける", () => {
    const signCount = { total: 4, byKind: { cycle: 2, "hidden-coupling": 1, 架空の種類: 1 } }

    expect(layerRowsOf(box({ signCount }), "sign")).toEqual([
      { text: "兆候 4件", emphasis: "main" },
      { text: "循環依存 2件・隠れた結合・架空の種類", emphasis: "sub" },
    ])
  })

  it("total が0か signCount が無いと「兆候なし」", () => {
    const none = [{ text: "兆候なし", emphasis: "main" }]

    expect(layerRowsOf(box({ signCount: { total: 0, byKind: {} } }), "sign")).toEqual(none)
    expect(layerRowsOf(box(), "sign")).toEqual(none)
  })
})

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

  it("差分があるあいだの変化は、1行目を前回から、2行目を30日にする。変わっていない箱は0", () => {
    const sinceViewed = { kind: "diff", commits: new Map([["a", 3]]) } as const
    const frequent = { changeFrequency: { commitCount: 12 } }

    expect(layerRowsOf(box(frequent), "change", sinceViewed)).toEqual([
      { text: "前回から 3 commits", emphasis: "main" },
      { text: "30日 12 commits", emphasis: "sub" },
    ])
    expect(layerRowsOf(box({ id: "z", ...frequent }), "change", sinceViewed)).toEqual([
      { text: "前回から 0 commits", emphasis: "main" },
      { text: "30日 12 commits", emphasis: "sub" },
    ])
  })
})
