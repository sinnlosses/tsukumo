import type { ReactElement } from "react"

import { TaskList as TaskListBase } from "../../../../src/browser/features/task-board/task-list.tsx"
import { TaskSearchField } from "../../../../src/browser/features/task-board/task-search-field.tsx"
import { TaskSheet } from "../../../../src/browser/features/task-board/task-sheet.tsx"
import { useTaskListModel } from "../../../../src/browser/features/task-board/use-task-list-model.ts"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import type { TaskSummaryResult } from "../../../../src/shared/repository/task-summary.ts"

/**
 * サイドバーの区画と同じ組み合わせ（探す欄と一覧が1つの状態を共有する）に、会話の画面に置くサイドシートを並べる。
 * サイドバーとサイドシートは別の木だが、同じ `useSideSheet` を読む。
 */
export function TaskList(props: { readonly tasks: TaskSummaryResult }): ReactElement {
  const { model, rootRef } = useTaskListModel(props.tasks)
  const subject = useSideSheet((state) => state.sheet)
  return (
    <>
      <TaskSearchField
        query={model.query}
        searching={model.searching}
        matchCount={model.matchCount}
        listId={model.listId}
        {...(model.activeRowDomId === undefined ? {} : { activeRowDomId: model.activeRowDomId })}
        onQueryChange={model.onQueryChange}
        onKeyDown={model.onSearchKeyDown}
      />
      <TaskListBase tasks={props.tasks} model={model} rootRef={rootRef} />
      <TaskSheet tasks={props.tasks} sheet={subject} listModeAvailable />
    </>
  )
}

/**
 * 会話の画面と同じ DOM の順（サイドシート → サイドバーの一覧 → 下端の帯）に並べる。
 * サイドシートへの近道は DOM の順と違う先へ移るので、順をそろえて確かめる。
 */
export function TaskListBesideSheet(props: { readonly tasks: TaskSummaryResult }): ReactElement {
  const { model, rootRef } = useTaskListModel(props.tasks)
  const subject = useSideSheet((state) => state.sheet)
  return (
    <>
      <TaskSheet tasks={props.tasks} sheet={subject} listModeAvailable />
      <TaskListBase tasks={props.tasks} model={model} rootRef={rootRef} />
      <button type="button">架空の使用量</button>
    </>
  )
}

/** 開いているサイドシート（無ければ `null`）。 */
export function sheet(): Element | null {
  return document.querySelector("aside[aria-labelledby]")
}

/** 開いているサイドシートの `aria-labelledby` が指す題（閉じていれば無い）。 */
export function sheetTitle(): string | undefined {
  const id = sheet()?.getAttribute("aria-labelledby")
  return id === undefined || id === null
    ? undefined
    : (document.getElementById(id)?.textContent ?? undefined)
}
