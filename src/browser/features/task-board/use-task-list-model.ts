// サイドバーのタスク一覧の状態。探す語・↑↓ で選んでいる位置・済みの段の開閉を持ち、行とサイドシートをつなぐ。
// 探す欄（見出しの帯）と一覧（区画の中身）は別の場所に描かれるので、両方が読む状態をここに集める。
// 語と位置は保存しない。
//
// 行と段の見出しの口は止まり場所の群で、↑↓ はサイドシートの開閉によらず一覧の器（`rootRef`）が受ける。
// サイドシートを開いてもフォーカスは押した行に残り、Esc・Alt+← と、開いている行からシートへ移る Tab も一覧の器が受ける。
// 狭い画面（760px 以下）にはサイドシートの配置先が無いので、行を開くとタスクのモーダルをそのタスクを選んで開く。

import { useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react"

import type { TaskEpic, TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import { moveActiveIndex } from "../../domain/active-index.ts"
import { useTabStopGroup } from "../../domain/use-tab-stop-group.ts"
import { useExternalSync } from "../../hooks/use-external-sync.ts"
import { usePhoneWidth } from "../../hooks/use-phone-width.ts"
import { useComposerFocus } from "../../stores/composer-focus.ts"
import { useSideSheet, type SideSheetSubject } from "../../stores/side-sheet.ts"
import { useTaskBoardRequest } from "../../stores/task-board-request.ts"
import { isComposingKey } from "../../utils/composing-key.ts"
import { boardEntries } from "./domain/task-board-content.ts"
import { filteredEpicOf } from "./domain/task-epic.ts"
import { taskListTabStopsOf } from "./domain/task-list-tab-stop.ts"
import {
  SORT_OPEN_DOM_ID,
  TASK_LIST_DOM_ID,
  TASK_SHEET_DOM_ID,
  taskRowDomId,
} from "./domain/task-row-dom-id.ts"
import { isSearching, searchStages } from "./domain/task-search.ts"
import type { TaskStageGroup } from "./domain/task-stage.ts"
import { useTaskSearchQuery } from "./stores/task-search-query.ts"

/** 行とサイドシートのつなぎ。`openId` はサイドシートで開いているタスク（閉じていれば無い）。 */
export type TaskListSheet = {
  readonly openId?: string
  /**
   * 行を押したとき。広い幅では、開いている行なら閉じ、ほかの行ならサイドシートをそちらへ移す。
   * 狭い幅ではタスクのモーダルを開く。
   */
  readonly onOpenRow: (id: string) => void
}

export type TaskListModel = {
  readonly query: string
  readonly searching: boolean
  /** 絞っているエピック。絞っていなければ無い。 */
  readonly epic?: TaskEpic
  /** `taskId` は題を押した行。絞ると題のボタンが消えるので、フォーカスをその行へ移す。 */
  readonly onFilterEpic: (epicId: string, taskId: string) => void
  readonly onClearEpic: () => void
  readonly groups: readonly TaskStageGroup[]
  readonly doneOpen: boolean
  /** 選んでいる行の ID。選びが無ければ無い。 */
  readonly activeId?: string
  /** 探す欄の `aria-activedescendant`。 */
  readonly activeRowDomId?: string
  readonly matchCount: number
  readonly listId: string
  readonly sheet: TaskListSheet
  /** ドラフトの段の「仕分ける」。サイドシートの配置先が無い狭い幅では `none`。 */
  readonly sort:
    | { readonly kind: "none" }
    | { readonly kind: "some"; readonly open: boolean; readonly onToggle: () => void }
  readonly onQueryChange: (query: string) => void
  readonly onToggleDone: () => void
  readonly onSearchKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  /** 段の見出しの口と行の、止まり場所の群の tabIndex。鍵は口の DOM の id。 */
  readonly tabIndexOf: (domId: string) => 0 | -1
  readonly onListKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  readonly onListFocus: (event: FocusEvent<HTMLElement>) => void
  readonly onListBlur: (event: FocusEvent<HTMLElement>) => void
}

/** `rootRef` は一覧の器に付ける。モデルに入れると、モデルを読むたびに ref を描画中に読むことになる。 */
export function useTaskListModel(tasks: TaskSummaryResult): {
  readonly model: TaskListModel
  readonly rootRef: RefObject<HTMLDivElement | null>
} {
  const rootRef = useRef<HTMLDivElement>(null)
  const query = useTaskSearchQuery((state) => state.query)
  const setQuery = useTaskSearchQuery((state) => state.setQuery)
  const epicId = useTaskSearchQuery((state) => state.epicId)
  const filterEpic = useTaskSearchQuery((state) => state.filterEpic)
  const clearEpic = useTaskSearchQuery((state) => state.clearEpic)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [doneOpen, setDoneOpen] = useState(false)
  const requestFocus = useComposerFocus((state) => state.requestFocus)
  const sheetState = useSideSheet((state) => state.sheet)
  const openSheet = useSideSheet((state) => state.open)
  const toggleSheet = useSideSheet((state) => state.toggle)
  const toggleSort = useSideSheet((state) => state.toggleSort)
  const backSheet = useSideSheet((state) => state.back)
  const closeSheet = useSideSheet((state) => state.close)
  const setOrder = useSideSheet((state) => state.setOrder)
  const openTask = useTaskBoardRequest((request) => request.openTask)
  const phone = usePhoneWidth()

  const searching = isSearching(query)
  const epic = tasks.kind === "known" ? filteredEpicOf(tasks.items, epicId) : undefined
  // 待ちの輪は全件で判定するので、エピックで絞るのは判定のあと。
  const entries = tasks.kind === "known" ? boardEntries(tasks.items) : []
  const groups = searchStages(
    epic === undefined ? entries : entries.filter((entry) => entry.task.epic?.id === epic.id),
    query,
  )
  const stops = taskListTabStopsOf(groups, { searching, doneOpen, sortShown: !phone })
  const shownIds = stops.flatMap((stop) => (stop.taskId === undefined ? [] : [stop.taskId]))
  const activeId = shownIds[activeIndex]
  const openId = sheetState.kind === "task" ? sheetState.id : undefined
  const openStage = groups.find((group) =>
    group.entries.some((entry) => entry.task.id === openId),
  )?.stage
  const group = useTabStopGroup({
    keys: stops.map((stop) => stop.domId),
    ...chosenStopOf(sheetState),
    axis: "vertical",
    chosenTabTarget: TASK_SHEET_DOM_ID,
    onMove: (domId) => {
      const taskId = stops.find((stop) => stop.domId === domId)?.taskId
      if (taskId !== undefined && (sheetState.kind === "task" || sheetState.kind === "sort")) {
        openSheet(taskId)
      }
    },
  })

  // 並びの配列は描画のたびに作り直るので、字に畳んで変わったときだけ書く。
  const orderKey = shownIds.join("\n")
  useExternalSync(() => {
    setOrder("task", orderKey === "" ? [] : orderKey.split("\n"))
  }, [orderKey, setOrder])

  const focusRow = (taskId: string): void => {
    rootRef.current?.ownerDocument.getElementById(taskRowDomId(taskId))?.focus()
  }

  const onOpenRow = (id: string): void => {
    if (phone) {
      openTask(id, query)
    } else {
      toggleSheet(id)
    }
  }

  const onQueryChange = (next: string): void => {
    setQuery(next)
    setActiveIndex(isSearching(next) ? 0 : -1)
  }

  // ↑↓ の位置は並びの中の番号なので、並びが入れ替わる絞り込みの切り替えでは選び直す。
  const resetActive = (): void => {
    setActiveIndex(searching ? 0 : -1)
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (isComposingKey(event.nativeEvent) || event.metaKey || event.ctrlKey || event.altKey) {
      return
    }
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        const nextIndex = moveActiveIndex(
          activeIndex,
          event.key === "ArrowDown" ? 1 : -1,
          shownIds.length,
        )
        setActiveIndex(nextIndex)
        const nextId = shownIds[nextIndex]
        if (openId !== undefined && nextId !== undefined) {
          openSheet(nextId)
        }
        return
      }
      case "Enter":
        if (activeId !== undefined) {
          event.preventDefault()
          onOpenRow(activeId)
        }
        return
      case "Escape":
        event.preventDefault()
        if (searching) {
          onQueryChange("")
        } else {
          requestFocus()
        }
        return
      default:
        return
    }
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    group.onKeyDown(event)
    if (
      event.defaultPrevented ||
      openId === undefined ||
      event.nativeEvent.isComposing ||
      event.metaKey ||
      event.ctrlKey
    ) {
      return
    }
    if (event.altKey) {
      if (
        event.key === "ArrowLeft" &&
        sheetState.kind === "task" &&
        sheetState.previousId !== undefined
      ) {
        event.preventDefault()
        backSheet()
      }
      return
    }
    if (event.key === "Escape") {
      event.preventDefault()
      focusRow(openId)
      closeSheet()
    }
  }

  const model: TaskListModel = {
    query,
    searching,
    ...(epic === undefined ? {} : { epic }),
    onFilterEpic: (id, taskId) => {
      filterEpic(id)
      resetActive()
      focusRow(taskId)
    },
    onClearEpic: () => {
      clearEpic()
      resetActive()
      // 外す口は条件の欄ごと消えるので、フォーカスを一覧の止まり場所へ移す。
      const stop = stops.find((candidate) => group.tabIndexOf(candidate.domId) === 0)
      if (stop !== undefined) {
        rootRef.current?.ownerDocument.getElementById(stop.domId)?.focus()
      }
    },
    groups,
    doneOpen,
    ...(activeId === undefined ? {} : { activeId, activeRowDomId: taskRowDomId(activeId) }),
    matchCount: shownIds.length,
    listId: TASK_LIST_DOM_ID,
    sheet: { ...(openId === undefined ? {} : { openId }), onOpenRow },
    sort: phone
      ? { kind: "none" }
      : { kind: "some", open: sheetState.kind === "sort", onToggle: toggleSort },
    onQueryChange,
    onToggleDone: () => {
      if (doneOpen && openStage === "done") {
        closeSheet()
      }
      setDoneOpen(!doneOpen)
    },
    onSearchKeyDown,
    tabIndexOf: group.tabIndexOf,
    onListKeyDown,
    onListFocus: group.onFocus,
    onListBlur: group.onBlur,
  }
  return { model, rootRef }
}

/** 群で開いている口。ドラフトの分類を開いていれば「仕分ける」。 */
function chosenStopOf(sheet: SideSheetSubject): { readonly chosen?: string } {
  switch (sheet.kind) {
    case "task":
      return { chosen: taskRowDomId(sheet.id) }
    case "sort":
      return { chosen: SORT_OPEN_DOM_ID }
    case "closed":
    case "memory":
      return {}
  }
}
