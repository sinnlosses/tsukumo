import { fireEvent, screen } from "@testing-library/react"
import type { ReactElement } from "react"

import { TaskEpicFilter } from "../../../../src/browser/features/task-board/task-epic-filter.tsx"
import { TaskList as TaskListBase } from "../../../../src/browser/features/task-board/task-list.tsx"
import { TaskSearchField } from "../../../../src/browser/features/task-board/task-search-field.tsx"
import { TaskSheet } from "../../../../src/browser/features/task-board/task-sheet.tsx"
import { useTaskListModel } from "../../../../src/browser/features/task-board/use-task-list-model.ts"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem, knownTaskSummary, taskStatusOfWord } from "../../../fixture/session-state.ts"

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
      {model.epic !== undefined && (
        <TaskEpicFilter epic={model.epic} tasks={props.tasks} onClear={model.onClearEpic} />
      )}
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

export function known(items: readonly TaskSummaryItem[]): TaskSummaryResult {
  return knownTaskSummary(items)
}

// フィクスチャはすべて手で書いた架空のタスク（タスクファイルの内容は会話ではないが、
// テストのフィクスチャとしても実物は使わない）。
export const TASKS: readonly TaskSummaryItem[] = [
  fakeTaskItem("X-001", { summary: "架空のタスク1" }),
  fakeTaskItem("X-002", { summary: "架空のタスク2", status: "done" }),
  { ...fakeTaskItem("X-003", { summary: "架空のタスク3" }), status: taskStatusOfWord(undefined) },
  fakeTaskItem("X-004", { summary: "架空のタスク4", status: "doing" }),
]

/** 行のボタン。 */
export function row(id: string): HTMLElement {
  const element = document.getElementById(`task-row-${id}`)
  if (element === null) {
    throw new Error(`${id} の行が無い`)
  }
  return element
}

/** 済みの段の見出しを押して開閉する。 */
export function openDoneStage(): void {
  const fold = screen.queryByRole("button", { name: /^済み/ })
  if (fold !== null) {
    fireEvent.click(fold)
  }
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
