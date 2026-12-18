// サイドバーのタスクの一覧の、止まり場所の群に入る口（段の見出しの口と行）の並び。

import type { TaskStage } from "./task-board-view.ts"
import { SORT_OPEN_DOM_ID, taskRowDomId, taskStageHeadDomId } from "./task-row-dom-id.ts"
import type { TaskStageGroup } from "./task-stage.ts"

/** 群の口。行なら `taskId` を持つ。 */
export type TaskListTabStop = { readonly domId: string; readonly taskId?: string }

type TaskListTabStopView = {
  readonly searching: boolean
  readonly doneOpen: boolean
  /** ドラフトの段の「仕分ける」を出すか。 */
  readonly sortShown: boolean
}

/** 見出しを畳みの口にする段か。探しているあいだは畳まない。 */
export function foldsStage(stage: TaskStage, searching: boolean): boolean {
  return stage === "done" && !searching
}

/** 画面の上からの順。畳んだ済みの段の行は入れない。 */
export function taskListTabStopsOf(
  groups: readonly TaskStageGroup[],
  view: TaskListTabStopView,
): readonly TaskListTabStop[] {
  return groups.flatMap((group) => {
    const foldable = foldsStage(group.stage, view.searching)
    const rows =
      foldable && !view.doneOpen
        ? []
        : group.entries.map((entry) => ({
            domId: taskRowDomId(entry.task.id),
            taskId: entry.task.id,
          }))
    return [...headStopsOf(group.stage, foldable, view.sortShown), ...rows]
  })
}

function headStopsOf(
  stage: TaskStage,
  foldable: boolean,
  sortShown: boolean,
): readonly TaskListTabStop[] {
  if (foldable) {
    return [{ domId: taskStageHeadDomId(stage) }]
  }
  return stage === "draft" && sortShown ? [{ domId: SORT_OPEN_DOM_ID }] : []
}
