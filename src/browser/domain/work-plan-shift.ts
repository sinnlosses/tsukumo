// `work_plan` の呼び出し1つで済んだフェーズと、そのまとめ（メインビューの中間レポート）を導く決まり。

import { phaseLabel } from "../../shared/session/work-plan-phase-number.ts"
import {
  currentPhaseOf,
  type LatestWorkPlan,
  phaseCount,
  type PlannedPhase,
  plannedPhasesOf,
  type WorkPlan,
} from "../../shared/session/work-plan.ts"
import { isBlankText } from "../../shared/utils/blank-text.ts"

/**
 * `work_plan` の呼び出し1つでフェーズが移ったか。
 * `finished` は終えたフェーズ（見出しの字）とそのまとめで、中間レポートになる。
 */
export type PhaseShift = {
  readonly finished:
    | { readonly kind: "none" }
    | {
        readonly kind: "finished"
        readonly label: string
        readonly summary: string
        readonly skipped: boolean
      }
}

/**
 * 同じ依頼の中の前のワークプラン `previous` から `next` へ移ったときに、メインビューに出すもの（{@link PhaseShift}）。
 *
 * - 依頼で最初のワークプランと、全部のフェーズを終えたワークプランでは何も出さない（最後のフェーズのまとめは最終レポートが担う）
 * - 中間レポートは、前の今のフェーズのどれかが新しい並びで済んだフェーズになったときだけ出す。
 *   フェーズは名前と同じ名前のフェーズの中で何番目かで探すので、フェーズを進めながら後ろのフェーズを組み替えても終えたフェーズを見失わず、
 *   同じ名前の済んだフェーズを今のフェーズと取り違えない。
 *   戻った・組み替えただけで前の今のフェーズが済んでいない（今のフェーズ以降にある・並びから消えた）ときは出さない
 * - そのほか、前のワークプランのまとめ待ちのフェーズが新しい並びで済んでいれば、新しいまとめをそのフェーズの中間レポートにする
 */
export function phaseShiftOf(previous: LatestWorkPlan, next: WorkPlan): PhaseShift {
  const shifted = shiftedPhaseOf(previous, next)
  if (shifted.kind === "none") {
    return NO_PHASE_SHIFT
  }
  return {
    finished: {
      kind: "finished",
      label: phaseLabel({
        kind: "phase",
        indexes: [shifted.phase.index],
        count: phaseCount(next.phases),
        name: shifted.phase.name,
        range: next.delegatedRange,
      }),
      summary: shifted.summary,
      skipped: shifted.phase.skipped,
    },
  }
}

/**
 * `previous` から `next` へ移ったときに済んだフェーズ（`next` の並びのフェーズ）とそのまとめ。
 * 出す・出さないの条件は {@link phaseShiftOf} と同じで、出さないときは `none`。
 */
export function shiftedPhaseOf(
  previous: LatestWorkPlan,
  next: WorkPlan,
):
  | { readonly kind: "none" }
  | { readonly kind: "finished"; readonly phase: PlannedPhase; readonly summary: string } {
  if (previous.kind === "none" || currentPhaseOf({ kind: "planned", ...next }).kind === "none") {
    return NO_SHIFTED_PHASE
  }
  const nextPhases = plannedPhasesOf(next)
  const finishedNow = plannedPhasesOf(previous)
    .filter((phase) => phase.state === "current")
    .map((phase) => nextPhases.find((candidate) => candidate.key === phase.key))
    .find((found) => found?.state === "done")
  const { awaitingSummary } = previous
  const finished =
    finishedNow ??
    (awaitingSummary.kind === "awaiting"
      ? nextPhases.find(
          (candidate) => candidate.key === awaitingSummary.key && candidate.state === "done",
        )
      : undefined)
  if (finished === undefined || isBlankText(next.phaseSummary)) {
    return NO_SHIFTED_PHASE
  }
  return { kind: "finished", phase: finished, summary: next.phaseSummary }
}

const NO_PHASE_SHIFT = {
  finished: { kind: "none" },
} as const satisfies PhaseShift

const NO_SHIFTED_PHASE = { kind: "none" } as const
