import { describe, expect, it } from "vitest"

import {
  trendDiffOf,
  trendLineOf,
} from "../../../../../src/browser/features/architecture-map/domain/map-sign-trend.ts"

function points(...counts: readonly number[]) {
  return counts.map((count, index) => ({ end: `day-${String(index)}`, count }))
}

describe("傾向の字", () => {
  it.each([
    { name: "点が1つなら差は出さない", counts: [8], diff: "" },
    { name: "今が前より少ない", counts: [8, 9], diff: "7日前より1件減" },
    { name: "今が前より多い", counts: [10, 8], diff: "7日前より2件増" },
    { name: "同じ", counts: [8, 8], diff: "7日前と同じ" },
  ])("$name", ({ counts, diff }) => {
    expect(trendDiffOf(points(...counts))).toBe(diff)
  })

  it("5点は古い順に並べて件を付ける", () => {
    expect(trendLineOf(points(8, 9, 10, 17, 16))).toBe("16 → 17 → 10 → 9 → 8件")
  })
})
