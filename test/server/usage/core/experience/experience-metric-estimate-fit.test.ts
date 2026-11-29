import { describe, expect, it } from "vitest"

import { estimateFitOf } from "../../../../../src/server/usage/core/experience/experience-metric-estimate-fit.ts"
import type { ConclusionEntry } from "../../../../../src/server/usage/core/experience/experience-metric.ts"

// 値はすべて架空。

const DAY = 86_400_000
const MINUTE = 60_000
const NOW = 100 * DAY

type Overrides = Partial<
  Pick<ConclusionEntry, "moment" | "askingMs" | "estimate" | "delegated" | "planStopped">
>

/** 見込み 10〜20 分の結論の行。実際が `actualMinutes` 分。 */
function row(ageDays: number, actualMinutes: number, overrides: Overrides = {}): ConclusionEntry {
  return {
    at: NOW - ageDays * DAY,
    sessionId: "claude-session-1",
    kind: "conclusion",
    moment: "deliver",
    untilConclusionMs: actualMinutes * MINUTE,
    askingMs: 0,
    askCount: 0,
    estimate: { minMinutes: 10, maxMinutes: 20 },
    delegated: false,
    phaseCount: 0,
    planStopped: false,
    ...overrides,
  }
}

function rows(count: number, actualMinutes: number, overrides: Overrides = {}) {
  return Array.from({ length: count }, (_, index) => row(1 + index / 100, actualMinutes, overrides))
}

describe("estimateFitOf", () => {
  it("下限の5件に満たない群は持たず、5件で持つ", () => {
    expect(estimateFitOf(rows(4, 10), NOW)).toEqual({})
    expect(estimateFitOf(rows(5, 10), NOW).solo).toEqual({ count: 5, ratio: 0.5, inRange: 5 })
  })

  it("実際は結論までから答え待ちを引く。倍率は上限に対する中央値の小数1桁", () => {
    const entries = [18, 22, 30, 24, 40].map((minutes) =>
      row(1, minutes + 6, { askingMs: 6 * MINUTE }),
    )
    expect(estimateFitOf(entries, NOW).solo).toEqual({ count: 5, ratio: 1.2, inRange: 1 })
  })

  it("範囲は下限以上・上限以下の端を含む", () => {
    const entries = [10, 20, 9.9, 20.1, 15].map((minutes) => row(1, minutes))
    expect(estimateFitOf(entries, NOW).solo?.inRange).toBe(3)
  })

  it("28日の外・stumble・planStopped・見積もり無しの行は数えない", () => {
    const entries = [
      ...rows(4, 10),
      row(29, 10),
      row(1, 10, { moment: "stumble" }),
      row(1, 10, { planStopped: true }),
      row(1, 10, { estimate: undefined }),
    ]
    expect(estimateFitOf(entries, NOW)).toEqual({})
  })

  it("委譲あり・なしを分け、群ごとに新しい順で30件まで取る", () => {
    const old = Array.from({ length: 5 }, () => row(20, 60))
    const entries = [...old, ...rows(30, 10), ...rows(5, 40, { delegated: true })]
    expect(estimateFitOf(entries, NOW)).toEqual({
      delegated: { count: 5, ratio: 2, inRange: 0 },
      solo: { count: 30, ratio: 0.5, inRange: 30 },
    })
  })

  it("倍率は小数1桁に丸める", () => {
    const entries = rows(5, 13)
    expect(estimateFitOf(entries, NOW).solo?.ratio).toBe(0.7)
  })
})
