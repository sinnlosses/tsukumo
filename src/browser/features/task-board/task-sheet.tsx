// サイドシート（サイドバーの行から開く、タスク1件の非モーダルの詳細と、ドラフトの分類の場面）の入口。
// 開いている面（`useSideSheet` の `sheet`）は配置先が読んで渡す。

import type { ReactElement } from "react"

import type { TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import type { SideSheetSubject } from "../../stores/side-sheet.ts"
import { DraftSortSheet } from "./draft-sort-sheet.tsx"
import { useTaskSheetView } from "./hooks/use-task-sheet-view.ts"
import { PresentationalTaskSheet } from "./presentational-task-sheet.tsx"

export function TaskSheet(props: {
  readonly tasks: TaskSummaryResult
  readonly sheet: SideSheetSubject
  /** タスクのモーダルが置かれている画面か。真のときだけ「一覧モードで開く」を出す。 */
  readonly listModeAvailable: boolean
}): ReactElement {
  const { sheet } = props
  if (sheet.kind === "sort") {
    return <DraftSortSheet tasks={props.tasks} />
  }
  return (
    <TaskDetailSheet
      tasks={props.tasks}
      sheet={sheet}
      listModeAvailable={props.listModeAvailable}
    />
  )
}

function TaskDetailSheet(props: {
  readonly tasks: TaskSummaryResult
  readonly sheet: Exclude<SideSheetSubject, { readonly kind: "sort" }>
  readonly listModeAvailable: boolean
}): ReactElement {
  return (
    <PresentationalTaskSheet
      view={useTaskSheetView(props.tasks, props.sheet, props.listModeAvailable)}
    />
  )
}
