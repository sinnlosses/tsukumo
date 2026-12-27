// 狭い画面の流れの末尾のいまの行。1行目は `workActivityOf` の1行で、
// 2行目は1行目の出どころがバックグラウンドタスクでないときだけ、バックグラウンドタスクの要約を添える。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import { backgroundSummaryLabel } from "../../../../../../features/current-work/current-work-step.ts"
import type { WorkActivity, WorkActivityLine } from "../../../domain/work-activity.ts"

export type NowLine =
  | { readonly kind: "none" }
  | {
      readonly kind: "shown"
      readonly lead: WorkActivityLine
      readonly background?: BackgroundLine
    }

type BackgroundLine = { readonly text: string }

/** 答え待ちは出さない（答え待ちのカードが言う）。 */
export function nowLineOf(
  activity: WorkActivity,
  backgroundTasks: readonly BackgroundTask[],
): NowLine {
  if (activity.kind === "asking") {
    return { kind: "none" }
  }
  const summary =
    activity.kind === "background" ? undefined : backgroundSummaryLabel(backgroundTasks)
  return summary === undefined
    ? { kind: "shown", lead: activity }
    : { kind: "shown", lead: activity, background: { text: `バックグラウンドで ${summary}` } }
}
