// タスクの一覧のエピックを引く。

import {
  taskReadiness,
  type TaskEpic,
  type TaskSummaryItem,
} from "../../../../shared/repository/task-summary.ts"

/** エピックの子のうち、`/loop` が着手できる ID（着手可かつ `loopable` が `Y`）。一覧の順。 */
export function startableEpicTaskIdsOf(
  tasks: readonly TaskSummaryItem[],
  epicId: string,
): readonly string[] {
  return tasks
    .filter(
      (task) =>
        task.epic?.id === epicId && task.loopable === "Y" && taskReadiness(task)?.kind === "ready",
    )
    .map((task) => task.id)
}

/** 絞るエピック。子が一覧に無ければ `undefined`（絞っていない扱い）。 */
export function filteredEpicOf(
  tasks: readonly TaskSummaryItem[],
  epicId: string,
): TaskEpic | undefined {
  return tasks.find((task) => task.epic?.id === epicId)?.epic
}
