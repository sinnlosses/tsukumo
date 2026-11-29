import { describe, expect, it } from "vitest"

import { intendedEdgeListOf } from "../../../../src/browser/features/architecture-map/map-intended-edge-list.ts"
import type { MapView, MapViewBox } from "../../../../src/shared/architecture-map/map-view.ts"

function box(id: string, title: string): MapViewBox {
  return { id, title, level: 1, external: false, hasChildren: false, paths: [], problems: [] }
}

function viewOf(intendedEdges: MapView["intendedEdges"]): MapView {
  return {
    level: 1,
    boxes: [box("a", "アルファ"), box("b", "ベータ"), box("c", "ガンマ")],
    edges: [],
    intendedEdges,
    closedCount: 0,
    findings: [],
  }
}

function listOf(intendedEdges: MapView["intendedEdges"]) {
  const view = viewOf(intendedEdges)
  const alpha = view.boxes[0]
  if (alpha === undefined) {
    throw new Error("alpha が無い")
  }
  return intendedEdgeListOf(alpha, view)
}

describe("intendedEdgeListOf", () => {
  it("理由のある定義のエッジは、向きと相手と理由と「定義」の行になる", () => {
    const list = listOf([
      { from: "a", to: "b", reason: "R1", origin: "definition" },
      { from: "c", to: "a", reason: "R2", origin: "definition" },
    ])

    expect(
      list.reasoned.map(({ direction, counterpart, reason, origin }) => [
        direction,
        counterpart,
        reason,
        origin,
      ]),
    ).toEqual([
      ["out", "ベータ", "R1", "定義"],
      ["in", "ガンマ", "R2", "定義"],
    ])
    expect(list.unreasoned).toEqual([])
  })

  it("label だけで reason の無いエッジは理由の行にならず、本数に数える", () => {
    const list = listOf([{ from: "a", to: "b", label: "SDK", origin: "definition" }])

    expect(list.reasoned).toEqual([])
    expect(list.unreasoned).toEqual([{ origin: "定義", count: 1 }])
  })

  it("出どころごとの本数を、多い順に分ける", () => {
    const list = listOf([
      { from: "a", to: "b", origin: "definition" },
      { from: "a", to: "c", origin: "server-feature-edge:x" },
      { from: "c", to: "a", origin: "server-feature-edge:x" },
    ])

    expect(list.unreasoned).toEqual([
      { origin: "server-feature-edge:x", count: 2 },
      { origin: "定義", count: 1 },
    ])
  })

  it("粗い段で重なった2本は束ねず、元の from・to の名前を添える", () => {
    const list = listOf([
      { from: "a", to: "b", reason: "R1", origin: "definition", source: { from: "a", to: "c" } },
      { from: "a", to: "b", reason: "R2", origin: "definition", source: { from: "c", to: "b" } },
    ])

    expect(list.reasoned.map((row) => row.counterpart)).toEqual([
      "ベータ（アルファ → ガンマ）",
      "ベータ（ガンマ → ベータ）",
    ])
    expect(new Set(list.reasoned.map((row) => row.key)).size).toBe(2)
  })

  it("理由を持つエッジが0本なら、本数だけが出る", () => {
    const list = listOf([{ from: "a", to: "b", origin: "definition" }])

    expect(list.reasoned).toEqual([])
    expect(list.unreasoned).toEqual([{ origin: "定義", count: 1 }])
  })

  it("端になるエッジが0本なら空", () => {
    expect(listOf([{ from: "b", to: "c", reason: "R" }])).toEqual({ reasoned: [], unreasoned: [] })
  })

  it("origin が無ければ「出どころの記録なし」", () => {
    expect(listOf([{ from: "a", to: "b", reason: "R" }]).reasoned[0]?.origin).toBe(
      "出どころの記録なし",
    )
  })

  it("理由の行と本数の合計は、端になるエッジの本数に一致する", () => {
    const list = listOf([
      { from: "a", to: "b", reason: "R", origin: "definition" },
      { from: "a", to: "c", label: "x" },
      { from: "c", to: "a", origin: "definition" },
      { from: "b", to: "c", origin: "definition" },
    ])

    const counted = list.unreasoned.reduce((sum, entry) => sum + entry.count, 0)
    expect(list.reasoned.length + counted).toBe(3)
  })
})
