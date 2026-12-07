// フェーズの印。済んだフェーズは「✓」（飛ばしたフェーズは「/」）、ほかのフェーズはフェーズの番号の序数、番号を持たないフェーズは「…」。

import { plannedPhaseNumber } from "../../shared/session/work-plan-phase-number.ts"
import type { LatestWorkPlan, PlannedPhase } from "../../shared/session/work-plan.ts"

export const CHECK_MARK = "✓"
const SKIPPED_MARK = "/"
const UNNUMBERED_MARK = "…"

export function phaseMarkOf(
  plan: LatestWorkPlan,
  phase: Pick<PlannedPhase, "index" | "state" | "skipped">,
): string {
  if (phase.state === "done") {
    return doneMarkOf(phase.skipped)
  }
  if (plan.kind !== "planned") {
    return UNNUMBERED_MARK
  }
  const number = plannedPhaseNumber(plan, phase)
  return number.kind === "numbered" ? number.ordinals : UNNUMBERED_MARK
}

function doneMarkOf(skipped: boolean): string {
  return skipped ? SKIPPED_MARK : CHECK_MARK
}
