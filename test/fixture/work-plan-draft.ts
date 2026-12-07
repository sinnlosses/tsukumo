// フェーズの名前とまとめはすべて架空のもの。

import type { LatestWorkPlan, WorkPlan, WorkPlanEntry } from "../../src/shared/session/work-plan.ts"

export const PHASES = ["架空のフェーズA", "架空のフェーズB", "架空のフェーズC"]

export const GROUPED: readonly WorkPlanEntry[] = [
  "架空のフェーズA",
  ["架空のフェーズB", "架空のフェーズC"],
  "架空のフェーズD",
]

export function planned(
  phases: readonly WorkPlanEntry[],
  current: number,
  finishedInGroup: readonly string[] = [],
): LatestWorkPlan {
  return {
    kind: "planned",
    phases,
    phaseIds: [],
    current,
    finishedInGroup,
    phaseSummary: "",
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
  }
}

export function next(
  phases: readonly WorkPlanEntry[],
  current: number,
  phaseSummary = "",
  finishedInGroup: readonly string[] = [],
): WorkPlan {
  return {
    phases,
    phaseIds: [],
    current,
    finishedInGroup,
    phaseSummary,
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
  }
}
