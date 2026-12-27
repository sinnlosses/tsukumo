// 終えたタスクの、タスクの節目を数える判断だけを持つ。
// ファイル I/O も外のコマンドも触らない純関数。
// 数え方の規則の正典は `docs/requirements.md`「成果の振り返り」。
//
// 会話の文面は扱わない。運ぶのはタスクの ID・summary だけ。

import { sortBy } from "remeda"

import type { AchievementMilestone } from "../../../shared/achievement/achievement.ts"
import type { DoneTask } from "../../../shared/repository/task-summary.ts"

/** その日に終えたタスクの1件。 */
export type TaskSummaryDiffItem = { readonly id: string; readonly summary: string }

/** タスクの節目の刻み（仮）。 */
const TASK_MILESTONE_STEP = 250

/** {@link taskMilestoneOf} が数える1件。 */
export type TaskMilestoneItem = Pick<DoneTask, "id" | "closedAtEpochMilliseconds">

/**
 * タスクの節目。その日に終えたタスクを閉じた時刻の順（同じ時刻なら ID の順）に、前の日の終わりまでの通算の数（`totalBeforeToday`）に足していき、{@link TASK_MILESTONE_STEP} の倍数に届いたものを返す。
 * 1日に複数の刻みをまたいだら、大きいほう（最後に届いたもの）だけを返す。
 */
export function taskMilestoneOf(
  items: readonly TaskMilestoneItem[],
  totalBeforeToday: number,
): AchievementMilestone | undefined {
  const sorted = sortBy(
    items,
    [(item) => item.closedAtEpochMilliseconds, "asc"],
    [(item) => item.id, "asc"],
  )
  let running = totalBeforeToday
  let crossed: AchievementMilestone | undefined
  for (const item of sorted) {
    running += 1
    if (running % TASK_MILESTONE_STEP === 0) {
      crossed = { count: running, taskId: item.id }
    }
  }
  return crossed
}
