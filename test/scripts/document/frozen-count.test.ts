import { describe, expect, it } from "vitest"

import { lowerFrozenCounts } from "../../../scripts/document/frozen-count.ts"

const SAMPLE = [
  "// 前置き",
  "export const FROZEN = {",
  '  "a.md": 3,',
  '  "b.md": 2,',
  '  "c.md": 1,',
  "  bare: 4,",
  "}",
  "const OTHER = {",
  '  "a.md": 9,',
  "}",
].join("\n")

describe("lowerFrozenCounts", () => {
  it("実数が小さい行だけ下げ、0 の行は消し、ほかの宣言は触らない", () => {
    expect(lowerFrozenCounts(SAMPLE, "FROZEN", { "a.md": 1, "b.md": 5, bare: 4 })).toBe(
      [
        "// 前置き",
        "export const FROZEN = {",
        '  "a.md": 1,',
        '  "b.md": 2,',
        "  bare: 4,",
        "}",
        "const OTHER = {",
        '  "a.md": 9,',
        "}",
      ].join("\n"),
    )
  })

  it("実数が例外リストに無いキーは増やさない", () => {
    expect(
      lowerFrozenCounts(SAMPLE, "FROZEN", { "a.md": 3, "b.md": 2, "c.md": 1, bare: 4, "d.md": 7 }),
    ).toBe(SAMPLE)
  })

  it("宣言が無ければ throw する", () => {
    expect(() => lowerFrozenCounts(SAMPLE, "MISSING", {})).toThrow("MISSING の宣言が見つからない")
  })
})
