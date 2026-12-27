import { describe, expect, it } from "vitest"

import { targetVerdictOf } from "../../../../../src/browser/features/report/domain/target-verdict.ts"

describe("targetVerdictOf", () => {
  it.each([
    ["up", 120, 100, "met"],
    ["up", 80, 100, "missed"],
    ["up", 100, 100, "met"],
    ["down", 120, 100, "missed"],
    ["down", 80, 100, "met"],
    ["down", 100, 100, "met"],
  ] as const)("better=%s の %d は目標 %d に対して %s", (better, actual, goal, verdict) => {
    expect(targetVerdictOf(actual, goal, better)).toBe(verdict)
  })
})
