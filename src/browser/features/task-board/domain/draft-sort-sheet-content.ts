// ドラフトの分類の場面に並べるドラフトの札。一覧の順のまま、ドラフトの全件を札にする。

import { hasTaskStatus, type TaskSummaryItem } from "../../../../shared/repository/task-summary.ts"
import { codeSpanParts } from "../../../domain/code-span.ts"
import { choiceOf, type DraftSortState } from "./draft-sort.ts"
import { boardEntries } from "./task-board-content.ts"
import type { DraftSortCard } from "./task-board-view.ts"

const BODY_HEAD_LENGTH = 140

export function draftTasksOf(items: readonly TaskSummaryItem[]): readonly TaskSummaryItem[] {
  return items.filter((task) => hasTaskStatus(task, "draft"))
}

export function draftSortCardsOf(
  drafts: readonly TaskSummaryItem[],
  sort: DraftSortState,
): readonly DraftSortCard[] {
  return boardEntries(drafts).map(({ task, state }) => ({
    id: task.id,
    state,
    ...(task.difficulty === undefined ? {} : { difficulty: task.difficulty }),
    summary: codeSpanParts(task.summary),
    bodyHead: bodyHeadOf(task.body),
    choice: choiceOf(sort, task.id),
    reason: sort.reasons[task.id] ?? "",
  }))
}

function bodyHeadOf(body: string): string {
  const head = body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .join(" ")
  return head.length > BODY_HEAD_LENGTH ? `${head.slice(0, BODY_HEAD_LENGTH)}…` : head
}
