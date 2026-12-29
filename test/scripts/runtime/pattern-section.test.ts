import { describe, expect, it } from "vitest"

import { patternSection } from "../../../scripts/runtime/pattern-section.ts"

const rows = [
  { pattern: "change", taskGenre: "work" },
  { pattern: "change", taskGenre: "none" },
  { pattern: "change", taskGenre: "work" },
  { pattern: "answer", taskGenre: "none" },
  { pattern: "fictional-pattern", taskGenre: "decision" },
  { taskGenre: "work" },
  { taskGenre: "none" },
]

describe("報告のパターンの集計", () => {
  const [countTable = "", genreTable = ""] = patternSection(rows).split("\n\n")
  const genreLines = genreTable.split("\n").slice(1)

  it("パターンごとの件数と割合は、パターンを記録した行を分母にする", () => {
    expect(countTable).toContain("（パターンを記録した5件のうち）")
    expect(countTable).toMatch(/change\s+3\s+60\.0%/)
    expect(countTable).toMatch(/answer\s+1\s+20\.0%/)
    expect(countTable).toMatch(/halt\s+0\s+0\.0%/)
    expect(countTable).toMatch(/fictional-pattern\s+1\s+20\.0%/)
  })

  it("パターン × 報告の種類は、パターンごとに種類の件数を多い順に並べる", () => {
    expect(genreLines).toContainEqual(expect.stringMatching(/^\s+change\s+3件\s+work 2・none 1$/))
    expect(genreLines).toContainEqual(expect.stringMatching(/^\s+answer\s+1件\s+none 1$/))
    expect(genreLines).toContainEqual(expect.stringMatching(/^\s+halt\s+0件\s*$/))
  })

  it("入力に出たパターンは一覧に無い値も含めて全部出し、件数の合計はパターンを記録した行数になる", () => {
    const counted = genreLines.map((line) => /^\s+(\S+)\s+(\d+)件/.exec(line) ?? [])
    const names = counted.map(([, name]) => name)
    const total = counted.reduce((sum, [, , count]) => sum + Number(count), 0)

    expect(names).toEqual([
      "halt",
      "diagnosis",
      "decision",
      "proposal",
      "research",
      "measurement",
      "tasks",
      "review",
      "procedure",
      "change",
      "structure",
      "timeline",
      "answer",
      "none",
      "fictional-pattern",
    ])
    expect(total).toBe(5)
  })

  it("パターンを記録した行が無ければ1行だけ返す", () => {
    expect(patternSection([{ taskGenre: "work" }])).toBe("報告のパターン: 記録した行が無い")
  })
})
