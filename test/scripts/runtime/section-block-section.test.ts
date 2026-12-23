import { describe, expect, it } from "vitest"

import { sectionBlockSection } from "../../../scripts/runtime/section-block-section.ts"

const rows = [
  {
    sectionShapeTags: ["cause", "unspecified"],
    sectionBlockKinds: [["table", "list", "list"], ["prose"]],
    listStyles: ["fictional-style"],
    mermaidKinds: ["fictional-diagram"],
    driver: "sdk" as const,
  },
  {
    sectionShapeTags: ["cause"],
    sectionBlockKinds: [],
    listStyles: [],
    mermaidKinds: [],
    driver: "fake" as const,
  },
]

describe("札 × 節の塊の集計", () => {
  const section = sectionBlockSection(rows)

  it("札ごとに節数と、塊の種類を多い順に並べる", () => {
    expect(section).toContain("（2件の節3個。")
    expect(section).toMatch(/cause\s+2節 {2}list 2・table 1\n/)
    expect(section).toMatch(/unspecified\s+1節 {2}prose 1\n/)
  })

  it("list の style・mermaid の図種・駆動の表を、行の数を分母にして出す", () => {
    expect(section).toContain("`list` の style × レポート数（2件のうち）")
    expect(section).toMatch(/fictional-style\s+1\s+50\.0%/)
    expect(section).toContain("`mermaid` の図種 × レポート数（2件のうち）")
    expect(section).toMatch(/fictional-diagram\s+1\s+50\.0%/)
    expect(section).toContain("駆動 × レポート数（2件のうち）")
    expect(section).toMatch(/fake\s+1\s+50\.0%/)
    expect(section).toMatch(/sdk\s+1\s+50\.0%/)
  })

  it("行が無ければ1行だけ返す", () => {
    expect(sectionBlockSection([])).toBe(
      "札 × 節に出た塊の種類・list の style・mermaid の図種・駆動: 記録した行が無い",
    )
  })
})
