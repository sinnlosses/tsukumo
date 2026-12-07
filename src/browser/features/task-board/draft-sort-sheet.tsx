// サイドシートのドラフトの分類の場面の入口。

import type { ReactElement } from "react"

import type { TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import { useDraftSortSheet } from "./hooks/use-draft-sort-sheet.ts"
import { PresentationalDraftSortSheet } from "./presentational-draft-sort-sheet.tsx"

export function DraftSortSheet(props: { readonly tasks: TaskSummaryResult }): ReactElement {
  return <PresentationalDraftSortSheet view={useDraftSortSheet(props.tasks)} />
}
