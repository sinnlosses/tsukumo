// サイドバーのタスクの行とサイドシート、一覧モードの分類の場面の DOM の id。
// 行は `aria-controls` でサイドシートを指し、サイドシートは閉じたときに行へフォーカスを戻す。

import type { TaskStage } from "./task-board-view.ts"

/** 行のボタンの DOM の id（探す欄の `aria-activedescendant` も指す）。 */
export function taskRowDomId(taskId: string): string {
  return `task-row-${taskId}`
}

/** サイドバーのタスクの一覧（止まり場所の群の器）の DOM の id。サイドシートの最後の口の Tab は、この後ろの口へ移る。 */
export const TASK_LIST_DOM_ID = "task-list"

/** サイドバーの段の見出しの DOM の id。済みの段では畳みの口のボタンが持つ。 */
export function taskStageHeadDomId(stage: TaskStage): string {
  return `task-stage-${stage}`
}

/** サイドバーのドラフトの段の「仕分ける」の口。分類の場面を閉じたときにフォーカスを戻す。 */
export const SORT_OPEN_DOM_ID = "task-sort-open"

/** 一覧モードの件数の帯の「仕分ける」の口。分類の場面を閉じたときにフォーカスを戻す。 */
export const BOARD_SORT_OPEN_DOM_ID = "task-board-sort-open"

/** 一覧モードの右の欄に出す分類の場面の DOM の id。「仕分ける」の口の `aria-controls` が指す。 */
export const BOARD_SORT_PANE_DOM_ID = "task-board-sort"

/** サイドシートの `<aside>` の DOM の id。会話の画面に1つだけ置く。 */
export const TASK_SHEET_DOM_ID = "task-sheet"
