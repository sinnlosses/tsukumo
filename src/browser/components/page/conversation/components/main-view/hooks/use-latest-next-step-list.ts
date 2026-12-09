// 最新のやり取りの最終レポートから、区画「次の一手」に並べる次の一手を求める。
// 区画が出ているあいだ、入力欄の側が読む store に区画の鍵を載せる。

import type { TaskSummaryResult } from "../../../../../../../shared/repository/task-summary.ts"
import type { MainViewStep } from "../../../../../../../shared/session/main-view-shape.ts"
import { isRemainingVoiced } from "../../../../../../../shared/session/shown-reaction.ts"
import {
  nextStepsOfReport,
  nextTaskCandidatesOf,
  type NextStep,
} from "../../../../../../features/report/next-step.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { nextStepReportKey, useNextStepCards } from "../../../stores/next-step-card-list.ts"

export type LatestNextSteps =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly key: string; readonly steps: readonly NextStep[] }

export function useLatestNextSteps(
  turnId: number,
  newest: boolean,
  finalStep?: MainViewStep,
): LatestNextSteps {
  const tasks = useSession((session) => session.state.tasks)
  const remainingVoiced = useSession((session) => isRemainingVoiced(session.state))
  const dismissedKey = useNextStepCards((state) => state.dismissedKey)
  const latest =
    newest && finalStep !== undefined
      ? latestNextStepsOf(turnId, finalStep, tasks, remainingVoiced, dismissedKey)
      : NONE
  const shownKey = latest.kind === "shown" ? latest.key : undefined
  useExternalSync(() => {
    if (shownKey === undefined) {
      return undefined
    }
    useNextStepCards.getState().attach(shownKey)
    return () => {
      useNextStepCards.getState().detach(shownKey)
    }
  }, [shownKey])
  return latest
}

const NONE = { kind: "none" } as const satisfies LatestNextSteps

/** 次の一手が1件も無いとき・依頼を送って消したときは出さない。 */
function latestNextStepsOf(
  turnId: number,
  finalStep: MainViewStep,
  tasks: TaskSummaryResult,
  remainingVoiced: boolean,
  dismissedKey?: string,
): LatestNextSteps {
  const { body } = finalStep
  const key = nextStepReportKey(turnId, finalStep.id)
  if (body.kind !== "text" || key === dismissedKey) {
    return NONE
  }
  const steps = nextStepsOfReport(body.report, {
    sessionRemaining: body.sessionRemaining ?? { kind: "unrecorded" },
    remainingVoiced,
    ...(body.task.kind === "task"
      ? { outcome: body.task.outcome, nextTasks: nextTaskCandidatesOf(tasks, body.task.id) }
      : {}),
  })
  return steps.length === 0 ? NONE : { kind: "shown", key, steps }
}
