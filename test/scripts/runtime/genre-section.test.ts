import { describe, expect, it } from "vitest"

import { genreSection } from "../../../scripts/runtime/genre-section.ts"

const row = {
  taskGenre: "work",
  taskOutcome: "done",
  blockKinds: [],
  hasSourceReference: false,
  hasFavor: false,
}

const rows = [
  { ...row, taskGenre: "decision", blockKinds: ["options"] },
  { ...row, taskGenre: "decision" },
  { ...row, taskGenre: "research", hasSourceReference: true },
  { ...row, taskGenre: "research" },
  { ...row, taskGenre: "research" },
  { ...row, taskOutcome: "stopped", hasFavor: true },
  { ...row, taskOutcome: "stopped" },
  { ...row, taskOutcome: "stopped" },
]

describe("報告の種類と必須の塊の集計", () => {
  const [countTable = "", missingTable = ""] = genreSection(rows).split("\n\n")

  it("報告の種類ごとの件数と割合は、渡した行を分母にする", () => {
    expect(countTable).toContain("（task の最終レポート8件のうち）")
    expect(countTable).toMatch(/decision\s+2\s+25\.0%/)
    expect(countTable).toMatch(/research\s+3\s+37\.5%/)
    expect(countTable).toMatch(/unspecified\s+0\s+0\.0%/)
  })

  it("必須の塊が無い割合は、その種類・中断の行だけを分母にする", () => {
    expect(missingTable).toMatch(/判断\s+options 無し\s+1\s+2件のうち\s+50\.0%/)
    expect(missingTable).toMatch(/調べもの\s+出典も path:line も無し\s+2\s+3件のうち\s+66\.7%/)
    expect(missingTable).toMatch(/中断\s+favor 無し\s+2\s+3件のうち\s+66\.7%/)
  })

  it("行が無ければ1行だけ返す", () => {
    expect(genreSection([])).toBe("報告の種類と必須の塊が無い割合: 記録した行が無い")
  })
})
