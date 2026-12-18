// `<TaskSheet>`（サイドシート）のロジック。
// 開いているタスクは `useSideSheet` が持ち、ここはそのタスクの詳細と操作の口を一覧モードと同じ形（`selectionOf`）に畳み、
// 頼む口の確認の開閉を持つ。
// 開いているタスクがタスクの一覧から消えたら閉じる。探す語で行が隠れただけでは閉じない。
// 済みの段を畳んだときに閉じるのは `useTaskListModel` の `onToggleDone`。
// 外側（`KEEPS_SHEET_OPEN` の外）を押しても閉じる。
//
// つながりの札・本文中の ID・パンくずの「戻る」は、押すと詳細が作り直り押した要素ごと DOM から消えて
// フォーカスが body へ落ち、Esc・Alt+← が器に届かなくなる。`focusSignal` が増えるたびに器（`asideRef`）へフォーカスを戻す
// （0 のままの初回はフォーカスを奪わない）。

import { useRef, useState, type KeyboardEvent, type RefObject } from "react"

import type { TaskSummaryResult } from "../../../../shared/repository/task-summary.ts"
import { neighborKeyOf } from "../../../domain/tab-stop-group.ts"
import { useEventListener } from "../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { useTurnRunning } from "../../../stores/session.ts"
import { useSideSheet, type SideSheetSubject } from "../../../stores/side-sheet.ts"
import { useTaskBoardRequest } from "../../../stores/task-board-request.ts"
import type { EdgeTabTarget } from "../../../utils/tab-order.ts"
import { boardEntries, selectionOf } from "../domain/task-board-content.ts"
import type { TaskBoardSelection } from "../domain/task-board-view.ts"
import { TASK_LIST_DOM_ID, TASK_SHEET_DOM_ID, taskRowDomId } from "../domain/task-row-dom-id.ts"
import type { TaskRunConfirmOutcome } from "../domain/task-run-confirm-outcome.ts"
import type { TaskRunTarget } from "../domain/task-run-prompt.ts"
import { useTaskSearchQuery } from "../stores/task-search-query.ts"

/**
 * 押してもサイドシートを閉じない場所。サイドシートそのもの、行を押して切り替えるサイドバー、開いたまま書いて送る入力欄。
 * 頼む口の確認（`<dialog>`）はサイドシートの中に置かれるので、サイドシートに含まれる。
 */
const KEEPS_SHEET_OPEN = `#${TASK_SHEET_DOM_ID}, [data-region="sidebar"], [data-region="dispatch"]`

/**
 * 頼む口の確認。開いているあいだはサイドシートの Esc を受けない（Esc は上の確認だけを閉じる）。
 * 開閉はサイドシートの開閉と別に持ち、対象が一覧から消えてサイドシートが閉じても確認は残る。
 */
type TaskSheetConfirm =
  | { readonly kind: "closed" }
  | { readonly kind: "open"; readonly target: TaskRunTarget }

export type TaskSheetView =
  | {
      readonly kind: "closed"
      readonly confirm: TaskSheetConfirm
      readonly onConfirmClose: (outcome: TaskRunConfirmOutcome) => void
    }
  | {
      readonly kind: "open"
      readonly selection: Extract<TaskBoardSelection, { readonly kind: "some" }>
      /** 本文中の ID の自動リンクが照らす、いまの一覧に載っている ID。 */
      readonly knownIds: ReadonlySet<string>
      readonly confirm: TaskSheetConfirm
      /** 「一覧モードで開く」。タスクのモーダルが置かれている画面（仕事）だけ `some`。 */
      readonly listMode:
        | { readonly kind: "none" }
        | { readonly kind: "some"; readonly onOpen: () => void }
      /** つながり・パンくずで詳細を切り替えるたびにフォーカスを戻す器。 */
      readonly asideRef: RefObject<HTMLElement | null>
      /** 最後の口の Tab は一覧の群の次へ、最初の口の Shift+Tab は開いている行へ。 */
      readonly tabOut: EdgeTabTarget
      readonly onStep: (delta: 1 | -1) => void
      /** 前・次の口が押せるか。偽ならその向きの `onStep` は動かない。 */
      readonly canStep: { readonly previous: boolean; readonly next: boolean }
      /** 「×」と Esc。開いていた行へフォーカスを戻す。 */
      readonly onClose: () => void
      readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
      readonly onConfirmClose: (outcome: TaskRunConfirmOutcome) => void
    }

/** `listModeAvailable` は、タスクのモーダルが置かれている画面か（雑談の画面には置かれず、開く口を出さない）。 */
export function useTaskSheetView(
  tasks: TaskSummaryResult,
  sheet: Exclude<SideSheetSubject, { readonly kind: "sort" }>,
  listModeAvailable: boolean,
): TaskSheetView {
  const focusSignal = useSideSheet((state) => state.focusSignal)
  const openTask = useTaskBoardRequest((request) => request.openTask)
  const searchQuery = useTaskSearchQuery((state) => state.query)
  const step = useSideSheet((state) => state.step)
  const order = useSideSheet((state) => state.order.task)
  const jump = useSideSheet((state) => state.jump)
  const back = useSideSheet((state) => state.back)
  const close = useSideSheet((state) => state.close)
  const [confirm, setConfirm] = useState<TaskSheetConfirm>({ kind: "closed" })
  const turnRunning = useTurnRunning()

  const items = tasks.kind === "known" ? tasks.items : []
  const entries = boardEntries(items)
  const byId = new Map(entries.map((entry) => [entry.task.id, entry]))
  const entry = sheet.kind === "task" ? byId.get(sheet.id) : undefined
  const vanished = sheet.kind === "task" && tasks.kind === "known" && entry === undefined
  const asideRef = useRef<HTMLElement>(null)
  const shownFocusSignal = sheet.kind === "task" && entry !== undefined ? focusSignal : 0

  useExternalSync(() => {
    if (shownFocusSignal > 0) {
      asideRef.current?.focus()
    }
  }, [shownFocusSignal])

  useExternalSync(() => {
    if (vanished) {
      close()
    }
  }, [vanished, close])

  useEventListener(
    document,
    "pointerdown",
    (event) => {
      // フォーカスは押した先へ移るのに任せ、行へは戻さない。
      if (event.target instanceof Element && !event.target.closest(KEEPS_SHEET_OPEN)) {
        close()
      }
    },
    { enabled: sheet.kind === "task" && entry !== undefined && confirm.kind === "closed" },
  )

  if (sheet.kind !== "task" || entry === undefined) {
    return {
      kind: "closed",
      confirm,
      onConfirmClose: () => {
        setConfirm({ kind: "closed" })
      },
    }
  }

  const knownIds = new Set(items.map((item) => item.id))
  const closeToRow = (): void => {
    globalThis.document.getElementById(taskRowDomId(sheet.id))?.focus()
    setConfirm({ kind: "closed" })
    close()
  }

  return {
    kind: "open",
    selection: selectionOf(entry, entries, byId, {
      turnRunning,
      run: (taskId, request) => {
        setConfirm({ kind: "open", target: { kind: "task", taskId, request } })
      },
      onJump: (id) => {
        if (knownIds.has(id)) {
          jump(id)
        }
      },
      onCopy: (id) => {
        // 書けなかったとき（ウィンドウにフォーカスが無いなど）は何もしない。押し直せば済む。
        void navigator.clipboard.writeText(id).catch(() => {})
      },
      breadcrumb:
        sheet.previousId === undefined
          ? { kind: "none" }
          : { kind: "some", previousId: sheet.previousId, onBack: back },
    }),
    knownIds,
    confirm,
    listMode: listModeAvailable
      ? {
          kind: "some",
          onOpen: () => {
            closeToRow()
            openTask(sheet.id, searchQuery)
          },
        }
      : { kind: "none" },
    asideRef,
    tabOut: { afterId: TASK_LIST_DOM_ID, beforeId: taskRowDomId(sheet.id) },
    onStep: step,
    canStep: {
      previous: neighborKeyOf(order, sheet.id, -1) !== undefined,
      next: neighborKeyOf(order, sheet.id, 1) !== undefined,
    },
    onClose: closeToRow,
    onKeyDown: (event) => {
      if (
        confirm.kind === "open" ||
        event.nativeEvent.isComposing ||
        event.metaKey ||
        event.ctrlKey
      ) {
        return
      }
      if (event.altKey) {
        if (event.key === "ArrowLeft" && sheet.previousId !== undefined) {
          event.preventDefault()
          back()
        }
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        closeToRow()
      }
    },
    onConfirmClose: (outcome) => {
      setConfirm({ kind: "closed" })
      if (outcome === "sent") {
        closeToRow()
      }
    },
  }
}
