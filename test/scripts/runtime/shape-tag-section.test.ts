import { describe, expect, it } from "vitest"

import { shapeTagSection } from "../../../scripts/runtime/shape-tag-section.ts"

const rows = [
  {
    sectionShapeTags: ["cause", "unspecified"],
    forbiddenShapeSectionCount: 1,
    forbiddenShapeBlocks: [{ shapeTag: "cause", blockKind: "list", count: 2 }],
  },
  {
    sectionShapeTags: ["cause", "state"],
    forbiddenShapeSectionCount: 1,
    forbiddenShapeBlocks: [
      { shapeTag: "state", blockKind: "table", count: 5 },
      { shapeTag: "cause", blockKind: "list", count: 1 },
    ],
  },
]

describe("節の札の集計", () => {
  const lines = shapeTagSection(rows).split("\n")

  it("札ごとの節数と割合は、節の数を分母にする", () => {
    expect(lines[0]).toContain("（2件の節4個のうち。")
    expect(lines).toContainEqual(expect.stringMatching(/^\s+cause\s+2\s+50\.0%$/))
    expect(lines).toContainEqual(expect.stringMatching(/^\s+unspecified\s+1\s+25\.0%$/))
  })

  it("札が許さない塊を使った節の割合は、札を書いた節を分母にする", () => {
    expect(lines).toContain(
      "札が許さない塊を使った節（札を書いた節3個のうち。差し戻しにしない）: 2  66.7%",
    )
  })

  it("許さない組は塊の数を足して多い順に並べる", () => {
    const pairs = lines.slice(lines.indexOf("札が許さない組 × 塊の数:") + 1)

    expect(pairs).toEqual([
      expect.stringMatching(/^\s+state × table\s+5$/),
      expect.stringMatching(/^\s+cause × list\s+3$/),
    ])
  })

  it("許さない組が無ければ無いと書く", () => {
    const section = shapeTagSection([
      { sectionShapeTags: [], forbiddenShapeSectionCount: 0, forbiddenShapeBlocks: [] },
    ])

    expect(section).toContain("札が許さない組 × 塊の数:\n  （無い）")
  })

  it("行が無ければ1行だけ返す", () => {
    expect(shapeTagSection([])).toBe("節の札: 記録した行が無い")
  })
})
