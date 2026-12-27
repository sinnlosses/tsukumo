// サイドシートの分類の場面のロジック。
// 選びと却下の理由はこの場面が開いているあいだだけ持ち、閉じると初めに戻る（保存しない）。
// ドラフトが1件も無くなったら閉じる。

import { useState, type KeyboardEvent } from "react"

import type { TaskSummaryResult } from "../../../../shared/repository/task-summary.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { useTurnRunning } from "../../../stores/session.ts"
import { useSideSheet } from "../../../stores/side-sheet.ts"
import { redirectEdgeTab } from "../../../utils/tab-order.ts"
import { draftTasksOf } from "../domain/draft-sort-sheet-content.ts"
import type { DraftSortPanelView, TaskBoardConfirm } from "../domain/task-board-view.ts"
import { SORT_OPEN_DOM_ID, TASK_LIST_DOM_ID } from "../domain/task-row-dom-id.ts"
import type { TaskRunConfirmOutcome } from "../domain/task-run-confirm-outcome.ts"
import { useDraftSort } from "./use-draft-sort.ts"

export type DraftSortSheetView = {
  readonly panel: DraftSortPanelView
  readonly confirm: TaskBoardConfirm
  readonly onClose: () => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  readonly onConfirmClose: (outcome: TaskRunConfirmOutcome) => void
}

export function useDraftSortSheet(tasks: TaskSummaryResult): DraftSortSheetView {
  const close = useSideSheet((state) => state.close)
  const [confirm, setConfirm] = useState<TaskBoardConfirm>({ kind: "closed" })

  const drafts = tasks.kind === "known" ? draftTasksOf(tasks.items) : []
  const empty = tasks.kind === "known" && drafts.length === 0
  useExternalSync(() => {
    if (empty) {
      close()
    }
  }, [empty, close])

  const { panel } = useDraftSort(
    drafts,
    (target) => {
      setConfirm({ kind: "open", target })
    },
    useTurnRunning(),
  )
  const closeToOpener = (): void => {
    globalThis.document.getElementById(SORT_OPEN_DOM_ID)?.focus()
    setConfirm({ kind: "closed" })
    close()
  }

  return {
    panel,
    confirm,
    onClose: closeToOpener,
    onKeyDown: (event) => {
      if (
        confirm.kind === "open" ||
        event.nativeEvent.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        closeToOpener()
        return
      }
      redirectEdgeTab(event, { afterId: TASK_LIST_DOM_ID, beforeId: SORT_OPEN_DOM_ID })
    },
    onConfirmClose: (outcome) => {
      setConfirm({ kind: "closed" })
      if (outcome === "sent") {
        closeToOpener()
      }
    },
  }
}
