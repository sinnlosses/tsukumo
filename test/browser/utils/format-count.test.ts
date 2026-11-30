import { describe, expect, it } from "vitest"

import { formatCount, round } from "../../../src/browser/utils/format-count.ts"

describe("formatCount", () => {
  it.each([
    { name: "1000未満はそのまま", count: 999, text: "999" },
    { name: "1000以上は k を付ける", count: 60_000, text: "60.0k" },
    { name: "100万以上は M を付ける", count: 1_230_000, text: "1.23M" },
  ])("$name", ({ count, text }) => {
    expect(formatCount(count)).toBe(text)
  })
})

describe("round", () => {
  it("100以上は整数", () => {
    expect(round(123.4)).toBe("123")
  })
})
