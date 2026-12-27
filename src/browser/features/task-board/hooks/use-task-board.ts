// `<TaskBoard>`（タスクのモーダル）のロジック。
// 開いているか（と、開いたときに選ぶ行）は呼び出し側の `TaskBoardRequest` で、ここはそれを `<Dialog open={...}>` へ渡す形にするのと、次の2つを持つ。
// - 表示上の状態（検索の文字・絞り込みのバッジ・選んでいる ID・パンくず・開いている確認）。閉じると初めに戻す
// - 一覧を、行・絞り込みのバッジ・選んだタスクの詳細・操作の帯へ畳む
// CSS の class 名はここでは決めない。

import { useReducer, useRef, useState, type RefObject } from "react"

import type { TaskSummaryResult } from "../../../../shared/repository/task-summary.ts"
import {
  chosenBack,
  chosenJump,
  chosenOnOpen,
  chosenRow,
  isChosen,
  isPinned,
  settledOn,
  type BoardChosen,
  type BoardShownRow,
} from "../../../domain/board-selection.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { useTurnRunning } from "../../../stores/session.ts"
import type { TaskBoardRequest } from "../../../stores/task-board-request.ts"
import { isComposingKey } from "../../../utils/composing-key.ts"
import { returnFocus } from "../../../utils/focus-return.ts"
import { draftTasksOf } from "../domain/draft-sort-sheet-content.ts"
import {
  boardContent,
  boardEntries,
  defaultBoardRow,
  type BoardEntry,
  type BoardSelected,
  type BoardStageGroup,
} from "../domain/task-board-content.ts"
import { matchesFilter, matchesQuery } from "../domain/task-board-filter.ts"
import type {
  DraftSortPanelView,
  TaskBoardDraftSort,
  TaskBoardFilter,
  TaskBoardView,
} from "../domain/task-board-view.ts"
import { BOARD_SORT_OPEN_DOM_ID } from "../domain/task-row-dom-id.ts"
import type { TaskRunTarget } from "../domain/task-run-prompt.ts"
import { isSearching } from "../domain/task-search.ts"
import { stageTasks, TASK_STAGE_LABEL } from "../domain/task-stage.ts"
import { TASK_LIST_OPEN_DOM_ID } from "../task-list-open-dom-id.ts"
import { useDraftSort } from "./use-draft-sort.ts"

export type TaskBoardModel = TaskBoardView & {
  readonly frameRef: RefObject<HTMLDivElement | null>
}

/** 検索の文字・絞り込みのバッジ・選んでいる行と、詳細を押して切り替えた回数。閉じると `focusSignal` 以外を初めに戻す。 */
type BoardState = {
  /** 直近に受けた呼び出し側の頼み。props が差し替わったかを、描画中に `===` で見るために持つ。 */
  readonly request: TaskBoardRequest
  readonly query: string
  readonly filter: TaskBoardFilter
  /** 絞っている作業先。無ければ全部。 */
  readonly workRepo?: string
  readonly chosen: BoardChosen
  /**
   * つながりの札・本文中の ID・パンくずの「戻る」で切り替えるたびに増える。押した要素は
   * 詳細が丸ごと作り直る（`key={detail.id}`）ときに消えてフォーカスが body へ落ち、↑↓・Alt+← が器に届かなくなるので、
   * 増えるたびに器（`frameRef`）へフォーカスを戻す。0 のままの初回の描画では検索欄の `autoFocus` を奪わないよう戻さない
   * （一覧の行を選ぶ・↑↓ だけのときはフォーカスは落ちないので増やさない）。
   */
  readonly focusSignal: number
}

type BoardAction =
  | { readonly kind: "open"; readonly request: TaskBoardRequest }
  | { readonly kind: "close" }
  | { readonly kind: "query"; readonly query: string; readonly shown: BoardShownRow }
  | { readonly kind: "filter"; readonly filter: TaskBoardFilter; readonly shown: BoardShownRow }
  | {
      readonly kind: "workRepo"
      readonly workRepo?: string
      readonly shown: BoardShownRow
    }
  | { readonly kind: "select"; readonly id: string }
  | { readonly kind: "jump"; readonly id: string; readonly shownId: string }
  | { readonly kind: "back" }

export function useTaskBoard(
  tasks: TaskSummaryResult,
  request: TaskBoardRequest,
  onClose: () => void,
): TaskBoardModel {
  const open = request.kind === "open"
  const opener = request.kind === "open" ? request.opener : undefined
  useExternalSync(() => {
    if (!open) {
      return
    }
    return () => {
      returnFocus(TASK_LIST_OPEN_DOM_ID, opener)
    }
  }, [open, opener])
  const [state, send] = useReducer(boardReducer, request, initialBoardState)
  if (request !== state.request) {
    send({ kind: "open", request })
  }
  const frameRef = useRef<HTMLDivElement>(null)
  useExternalSync(() => {
    if (state.focusSignal > 0) {
      frameRef.current?.focus()
    }
  }, [state.focusSignal])
  const [confirming, setConfirming] = useState<TaskRunTarget>()
  const [sorting, setSorting] = useState(false)

  const { query, filter, workRepo, chosen } = state
  const items = tasks.kind === "known" ? tasks.items : []
  const drafts = draftTasksOf(items)
  // ドラフトが1件も無くなったら分類の場面を閉じる。閉じるのは描いたあとなので、その間も開いて見せない。
  const draftsGone = tasks.kind !== "loading" && drafts.length === 0
  useExternalSync(() => {
    if (draftsGone) {
      setSorting(false)
    }
  }, [draftsGone])
  const sortOpen = sorting && drafts.length > 0
  const turnRunning = useTurnRunning()
  const draftSort = useDraftSort(drafts, setConfirming, turnRunning)
  const entries = boardEntries(items)
  const byId = new Map(entries.map((entry) => [entry.task.id, entry]))
  const isVisible = (entry: BoardEntry): boolean =>
    matchesFilter(entry.state, filter) &&
    matchesQuery(entry.task, query) &&
    (workRepo === undefined || entry.task.workRepo === workRepo)
  const groups = stageGroups(
    entries.filter((entry) => isVisible(entry) || isPinned(chosen, entry.task.id)),
  )
  const rows = groups.flatMap((group) => group.entries)
  // 選んでいた行が絞り込み・検索で消えたときも、名指しが無いときと同じ行へ落ちる。
  const chosenEntry = rows.find((entry) => isChosen(chosen, entry.task.id))
  // 分類の場面を開いているあいだは、どの行も選ばず詳細も操作の帯も出さない。
  const selectedView: BoardSelected = sortOpen
    ? { kind: "none" }
    : chosenEntry === undefined
      ? defaultBoardRow(rows)
      : { kind: "some", entry: chosenEntry }
  const selected = selectedView.kind === "some" ? selectedView.entry : undefined
  const shown: BoardShownRow =
    selected === undefined ? { kind: "none" } : { kind: "row", key: selected.task.id }

  const knownIds = new Set(items.map((item) => item.id))
  const jumpTo = (id: string): void => {
    if (selected === undefined || !knownIds.has(id)) {
      return
    }
    send({ kind: "jump", id, shownId: selected.task.id })
  }

  const close = (): void => {
    send({ kind: "close" })
    setConfirming(undefined)
    setSorting(false)
    onClose()
  }

  /** 一覧で行を直に選ぶ（クリック・↑↓）。パンくずと一時的な行は引っ込み、分類の場面はその行の詳細に替わる。 */
  const select = (id: string): void => {
    setSorting(false)
    send({ kind: "select", id })
  }

  const toggleSort = (): void => {
    if (!sortOpen) {
      draftSort.reset()
    }
    setSorting(!sortOpen)
  }

  /** パンくずの「戻る」・Alt+←。戻る先が無ければ何もしない。 */
  const goBack = (): void => {
    send({ kind: "back" })
  }

  const changeQuery = (nextQuery: string): void => {
    send({ kind: "query", query: nextQuery, shown })
  }

  const move = (step: number): void => {
    const index = rows.findIndex((entry) => entry === selected)
    const next = rows[Math.min(Math.max(index + step, 0), rows.length - 1)]
    if (next !== undefined) {
      select(next.task.id)
    }
  }

  const content = boardContent(tasks, entries, byId, groups, selectedView, isVisible, knownIds, {
    query,
    filter,
    workRepo,
    turnRunning,
    run: (taskId, taskRequest) => {
      setConfirming({ kind: "task", taskId, request: taskRequest })
    },
    onJump: jumpTo,
    onCopy: (id) => {
      // 書けなかったとき（ウィンドウにフォーカスが無いなど）は何もしない。押し直せば済む。
      void navigator.clipboard.writeText(id).catch(() => {})
    },
    breadcrumb:
      chosen.kind === "jumped"
        ? { kind: "some", previousId: chosen.previousKey, onBack: goBack }
        : { kind: "none" },
  })

  return {
    open,
    content,
    draftSort: draftSortOf(drafts.length, sortOpen, draftSort.panel, toggleSort),
    confirm: confirming === undefined ? { kind: "closed" } : { kind: "open", target: confirming },
    onClose: close,
    onQueryChange: changeQuery,
    onFilter: (nextFilter) => {
      send({ kind: "filter", filter: nextFilter, shown })
    },
    onWorkRepo: (nextWorkRepo) => {
      send({ kind: "workRepo", workRepo: nextWorkRepo, shown })
    },
    onSelect: select,
    onKeyDown: (event) => {
      if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) {
        return
      }
      if (event.altKey) {
        if (event.key === "ArrowLeft") {
          event.preventDefault()
          goBack()
        }
        return
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        move(event.key === "ArrowDown" ? 1 : -1)
      }
    },
    onSearchKeyDown: (event) => {
      if (isComposingKey(event.nativeEvent) || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      if (event.key === "Escape") {
        if (isSearching(query)) {
          event.preventDefault()
          changeQuery("")
        }
        return
      }
      if (
        event.key === "Enter" &&
        content.kind === "known" &&
        content.selection.kind === "some" &&
        content.selection.run.kind === "available"
      ) {
        event.preventDefault()
        content.selection.run.onRun()
      }
    },
    onConfirmClose: (outcome) => {
      setConfirming(undefined)
      if (outcome === "sent") {
        close()
      }
    },
    frameRef,
  }
}

function initialBoardState(request: TaskBoardRequest): BoardState {
  return {
    request,
    query: queryOnOpen(request),
    filter: "all",
    chosen: chosenOnRequest(request),
    focusSignal: 0,
  }
}

/** 選択の移り方。描画中に出ている行（`BoardShownRow`）は、検索・絞り込み・飛ぶときに動作が運ぶ。 */
function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.kind) {
    case "open":
      return {
        ...state,
        request: action.request,
        query: queryOnOpen(action.request),
        filter: "all",
        workRepo: undefined,
        chosen: chosenOnRequest(action.request),
      }
    case "close":
      return {
        request: state.request,
        query: "",
        filter: "all",
        chosen: { kind: "first" },
        focusSignal: state.focusSignal,
      }
    case "query":
      return { ...state, query: action.query, chosen: settledOn(state.chosen, action.shown) }
    case "filter":
      return { ...state, filter: action.filter, chosen: settledOn(state.chosen, action.shown) }
    case "workRepo":
      return { ...state, workRepo: action.workRepo, chosen: settledOn(state.chosen, action.shown) }
    case "select":
      return { ...state, chosen: chosenRow(action.id) }
    case "jump":
      return {
        ...state,
        chosen: chosenJump(action.id, action.shownId),
        focusSignal: state.focusSignal + 1,
      }
    case "back":
      if (state.chosen.kind !== "jumped") {
        return state
      }
      return {
        ...state,
        chosen: chosenBack(state.chosen),
        focusSignal: state.focusSignal + 1,
      }
  }
}

function chosenOnRequest(request: TaskBoardRequest): BoardChosen {
  return chosenOnOpen(
    request.kind === "open" && request.focus.kind === "task" ? request.focus.id : undefined,
  )
}

function queryOnOpen(request: TaskBoardRequest): string {
  return request.kind === "open" ? request.query : ""
}

function draftSortOf(
  draftCount: number,
  sortOpen: boolean,
  panel: DraftSortPanelView,
  onToggle: () => void,
): TaskBoardDraftSort {
  if (draftCount === 0) {
    return { kind: "none" }
  }
  if (!sortOpen) {
    return { kind: "closed", onToggle }
  }
  return {
    kind: "open",
    onToggle,
    panel,
    onClose: () => {
      globalThis.document.getElementById(BOARD_SORT_OPEN_DOM_ID)?.focus()
      onToggle()
    },
    onPaneKeyDown: (event) => {
      event.stopPropagation()
    },
  }
}

/** ↑↓ もこの並びの順で動く。 */
function stageGroups(rows: readonly BoardEntry[]): readonly BoardStageGroup[] {
  return stageTasks(rows).map((group) => ({
    stage: group.stage,
    label: TASK_STAGE_LABEL[group.stage],
    entries: group.entries,
  }))
}
