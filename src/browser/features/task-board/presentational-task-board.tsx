// タスクのモーダルの中身だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
// 箱・頭・↑↓ を受ける枠は `BoardDialog` が持つ。
//
// 詳細は選んだタスクごとに作り直す（前のタスクで転がした位置を持ち越さない）。

import type { ReactElement } from "react"

import { BoardDialog } from "../../components/ui/board-dialog/board-dialog.tsx"
import { KeyHint } from "../../components/ui/key-hint/key-hint.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import { DraftSortBand, DraftSortPanel } from "./components/draft-sort-panel.tsx"
import { TaskBoardAction } from "./components/task-board-action.tsx"
import { TaskBoardColumns } from "./components/task-board-column-list.tsx"
import { TaskBoardFilterBar } from "./components/task-board-filter-bar.tsx"
import { TaskBoardList } from "./components/task-board-list.tsx"
import { TaskDetail } from "./components/task-detail.tsx"
import { TaskSkeleton } from "./components/task-skeleton.tsx"
import { BOARD_SORT_PANE_DOM_ID } from "./domain/task-row-dom-id.ts"
import type { TaskBoardModel } from "./hooks/use-task-board.ts"
import styles from "./task-board.module.css"
import { TaskRefreshButton } from "./task-refresh-button.tsx"
import { TaskRunConfirm } from "./task-run-confirm.tsx"

const SORT_TITLE_ID = "task-board-sort-title"

const KEYS = [
  { keys: "↑↓", label: "選ぶ" },
  { keys: "⏎", label: "頼む" },
  { keys: "Esc", label: "閉じる" },
]

export function PresentationalTaskBoard({ frameRef, ...props }: TaskBoardModel): ReactElement {
  const content = props.content
  return (
    <BoardDialog
      open={props.open}
      title="タスク"
      listed={
        content.kind === "known"
          ? {
              kind: "some",
              total: content.total,
              search: {
                label: "タスクを探す",
                placeholder: "ID・言葉で探す",
                query: content.query,
                listId: content.listId,
                activeOptionId: content.activeOptionId,
                onQueryChange: props.onQueryChange,
                onKeyDown: props.onSearchKeyDown,
              },
            }
          : { kind: "none" }
      }
      tools={<TaskRefreshButton box="regular" />}
      frameRef={frameRef}
      onKeyDown={props.onKeyDown}
      onClose={props.onClose}
      outsideFrame={
        props.confirm.kind === "open" && (
          <TaskRunConfirm target={props.confirm.target} onClose={props.onConfirmClose} />
        )
      }
    >
      {content.kind === "known" && (
        <TaskBoardFilterBar
          chips={content.chips}
          workRepos={content.workRepos}
          onWorkRepo={props.onWorkRepo}
          draftSort={props.draftSort}
          onFilter={props.onFilter}
        />
      )}
      {content.kind === "loading" && (
        <div className={styles["task-board-message"]}>
          <TaskSkeleton />
        </div>
      )}
      {content.kind === "unknown" && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["task-board-message"]}
        >
          タスクの一覧が読めない
        </Text>
      )}
      {content.kind === "empty" && (
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["task-board-message"]}
        >
          タスクが無い
        </Text>
      )}
      {content.kind === "known" && (
        <TaskBoardColumns
          list={
            <TaskBoardList
              listId={content.listId}
              stages={content.stages}
              omittedClosedCount={content.omittedClosedCount}
              onSelect={props.onSelect}
            />
          }
          detail={
            <>
              {props.draftSort.kind === "open" && (
                <section
                  id={BOARD_SORT_PANE_DOM_ID}
                  aria-labelledby={SORT_TITLE_ID}
                  className={styles["task-board-sort-pane"]}
                  onKeyDown={props.draftSort.onPaneKeyDown}
                >
                  <DraftSortPanel
                    panel={props.draftSort.panel}
                    titleId={SORT_TITLE_ID}
                    onClose={props.draftSort.onClose}
                  />
                </section>
              )}
              {content.selection.kind === "some" && (
                <TaskDetail
                  key={content.selection.detail.id}
                  detail={content.selection.detail}
                  titleId="task-board-detail-title"
                  breadcrumb={content.selection.breadcrumb}
                  knownIds={content.knownIds}
                  onJump={content.selection.onJump}
                  onCopy={content.selection.onCopy}
                />
              )}
            </>
          }
        />
      )}
      {content.kind === "known" && props.draftSort.kind === "open" && (
        <DraftSortBand band={props.draftSort.panel.band} />
      )}
      {content.kind === "known" && content.selection.kind === "some" && (
        <TaskBoardAction
          lead={<KeyHint keys={KEYS} />}
          opener={content.selection.opener}
          run={content.selection.run}
        />
      )}
    </BoardDialog>
  )
}
