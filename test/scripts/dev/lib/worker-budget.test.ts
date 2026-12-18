import { describe, expect, test } from "vitest"

import { workerBudget, workersPerStage } from "../../../../scripts/dev/lib/worker-budget.ts"

describe("workersPerStage", () => {
  test.each([
    { cores: 1, perStage: 1 },
    { cores: 4, perStage: 2 },
    { cores: 8, perStage: 3 },
    { cores: 10, perStage: 4 },
    { cores: 12, perStage: 5 },
    { cores: 16, perStage: 6 },
    { cores: 20, perStage: 8 },
  ])("$cores コアは単体と E2E に $perStage ずつ配る", ({ cores, perStage }) => {
    expect(workersPerStage(workerBudget(cores, undefined))).toBe(perStage)
  })

  test("上書きの予算が奇数なら切り捨て、1 なら最小の 1 を配る", () => {
    expect(workersPerStage(workerBudget(10, "5"))).toBe(2)
    expect(workersPerStage(workerBudget(10, "1"))).toBe(1)
  })
})

describe("workerBudget", () => {
  test("既定は10コアで8、正の整数の上書きは予算になり、読めない値は無視する", () => {
    expect(workerBudget(10, undefined)).toBe(8)
    expect(workerBudget(10, "4")).toBe(4)
    expect(workerBudget(10, "0")).toBe(8)
    expect(workerBudget(10, "abc")).toBe(8)
    expect(workerBudget(10, "")).toBe(8)
  })
})
