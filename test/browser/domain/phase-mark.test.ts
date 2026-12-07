import { describe, expect, it } from "vitest"

import { phaseMarkOf } from "../../../src/browser/domain/phase-mark.ts"
import { plannedPhasesOf, type PlannedWorkPlan } from "../../../src/shared/session/work-plan.ts"
import { GROUPED, next, PHASES } from "../../fixture/work-plan-draft.ts"

describe("phaseMarkOf", () => {
  it("済んだフェーズは「✓」、飛ばしたフェーズは「/」、ほかは序数", () => {
    const plan: PlannedWorkPlan = {
      kind: "planned",
      ...next(PHASES, 1),
      skippedPhases: ["架空のフェーズA"],
    }
    expect(plannedPhasesOf(plan).map((phase) => phaseMarkOf(plan, phase))).toEqual(["/", "2", "3"])
  })

  it("番号を持つフェーズは今のフェーズも後ろのフェーズも序数で数える", () => {
    const plan: PlannedWorkPlan = { kind: "planned", ...next(PHASES, 0) }
    expect(plannedPhasesOf(plan).map((phase) => phaseMarkOf(plan, phase))).toEqual(["1", "2", "3"])
  })

  it("数が未定の範囲の要素は「…」で、後ろのフェーズは後の群の序数", () => {
    const plan: PlannedWorkPlan = {
      kind: "planned",
      ...next(GROUPED, 1),
      delegatedRange: { kind: "pending", first: 1 },
    }
    expect(plannedPhasesOf(plan).map((phase) => phaseMarkOf(plan, phase))).toEqual([
      "✓",
      "…",
      "1",
      "2",
    ])
  })

  it("計画が無ければ、まだのフェーズは「…」", () => {
    const phase = { index: 0, state: "upcoming", skipped: false } as const
    expect(phaseMarkOf({ kind: "none" }, phase)).toBe("…")
  })
})
