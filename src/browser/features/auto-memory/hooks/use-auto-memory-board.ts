// `<AutoMemoryBoard>`（記憶の一覧モード）のロジック。
// 開いているか（と、開いたときに選ぶ行）は呼び出し側の `AutoMemoryBoardRequest` で、ここは表示上の状態
// （検索の文字・絞り込み・選んでいる行・パンくず）を持ち、写しを札・表・右の欄へ畳む。閉じると初めに戻す。
// 写しは開いているあいだだけ引く（一覧モードは閉じても会話の画面に付いたまま）。

import { useReducer, useRef, type KeyboardEvent, type RefObject } from "react"

import {
  chosenBack,
  chosenJump,
  chosenOnOpen,
  chosenRow,
  settledOn,
  type BoardChosen,
  type BoardShownRow,
} from "../../../domain/board-selection.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import type { AutoMemoryBoardRequest } from "../../../stores/auto-memory-board-request.ts"
import { localTimeZoneId } from "../../../utils/clock.ts"
import { returnFocus } from "../../../utils/focus-return.ts"
import { AUTO_MEMORY_LIST_OPEN_DOM_ID } from "../auto-memory-list-open-dom-id.ts"
import { autoMemoryArticleOf, type AutoMemoryArticleView } from "../domain/auto-memory-article.ts"
import {
  autoMemoryBoardOf,
  type AutoMemoryBoardChip,
  type AutoMemoryBoardFilter,
  type AutoMemoryBoardGroup,
} from "../domain/auto-memory-board.ts"
import { useAutoMemory } from "../use-auto-memory.ts"

/** 表（listbox）の DOM の id。検索欄の `aria-controls` が指す。 */
const LIST_ID = "auto-memory-board-list"

export type AutoMemoryBoardContent =
  | { readonly kind: "pending" }
  | { readonly kind: "not-loaded" }
  | { readonly kind: "empty" }
  | {
      readonly kind: "known"
      readonly total: number
      readonly query: string
      readonly filter: AutoMemoryBoardFilter
      readonly chips: readonly AutoMemoryBoardChip[]
      readonly groups: readonly AutoMemoryBoardGroup[]
      readonly listId: string
      /** 行の更新日を読むタイムゾーン。 */
      readonly timeZone: string
      /** 選んでいる行の DOM の id。行が0件なら無い。 */
      readonly activeOptionId?: string
      /** 右の欄。行が0件なら無い。 */
      readonly article?: AutoMemoryArticleView
    }

export type AutoMemoryBoardModel = {
  readonly open: boolean
  readonly content: AutoMemoryBoardContent
  readonly frameRef: RefObject<HTMLDivElement | null>
  readonly onClose: () => void
  readonly onQueryChange: (query: string) => void
  readonly onFilter: (filter: AutoMemoryBoardFilter) => void
  readonly onSelect: (fileName: string) => void
  /** ↑↓ と Alt+←。枠で受ける。 */
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  readonly onSearchKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

/** 検索の文字・絞り込み・選んでいる行と、本文のリンク・パンくずで切り替えた回数。閉じると `focusSignal` 以外を初めに戻す。 */
type BoardState = {
  /** 直近に受けた呼び出し側の頼み。props が差し替わったかを、描画中に `===` で見るために持つ。 */
  readonly request: AutoMemoryBoardRequest
  readonly query: string
  readonly filter: AutoMemoryBoardFilter
  readonly chosen: BoardChosen
  /**
   * 本文のリンク・パンくずの「戻る」で切り替えるたびに増える。押した要素は右の欄が作り直るときに消えて
   * フォーカスが body へ落ち、↑↓・Alt+← が枠に届かなくなるので、増えるたびに枠（`frameRef`）へフォーカスを戻す。
   * 0 のままの初回の描画では検索欄の `autoFocus` を奪わないよう戻さない。
   */
  readonly focusSignal: number
}

type BoardAction =
  | { readonly kind: "open"; readonly request: AutoMemoryBoardRequest }
  | { readonly kind: "close" }
  | { readonly kind: "query"; readonly query: string; readonly shown: BoardShownRow }
  | {
      readonly kind: "filter"
      readonly filter: AutoMemoryBoardFilter
      readonly shown: BoardShownRow
    }
  | { readonly kind: "select"; readonly fileName: string }
  | { readonly kind: "jump"; readonly fileName: string; readonly shownFileName: string }
  | { readonly kind: "back" }

export function useAutoMemoryBoard(
  request: AutoMemoryBoardRequest,
  onClose: () => void,
): AutoMemoryBoardModel {
  const open = request.kind === "open"
  const opener = request.kind === "open" ? request.opener : undefined
  useExternalSync(() => {
    if (!open) {
      return
    }
    return () => {
      returnFocus(AUTO_MEMORY_LIST_OPEN_DOM_ID, opener)
    }
  }, [open, opener])
  const report = useAutoMemory({ enabled: open })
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

  const { query, chosen } = state
  const view = autoMemoryBoardOf(report, state)
  const rows = view.kind === "known" ? view.rows : []
  const selected = view.kind === "known" ? view.selected : undefined
  const shown: BoardShownRow =
    selected === undefined ? { kind: "none" } : { kind: "row", key: selected.fileName }

  const close = (): void => {
    send({ kind: "close" })
    onClose()
  }
  const select = (fileName: string): void => {
    send({ kind: "select", fileName })
  }
  const goBack = (): void => {
    send({ kind: "back" })
  }
  const changeQuery = (nextQuery: string): void => {
    send({ kind: "query", query: nextQuery, shown })
  }
  const move = (step: number): void => {
    const index = rows.findIndex((row) => row.selected)
    const next = rows[Math.min(Math.max(index + step, 0), rows.length - 1)]
    if (next !== undefined) {
      select(next.entry.fileName)
    }
  }

  const timeZone = localTimeZoneId()
  const article =
    report.kind === "ready" && selected !== undefined
      ? autoMemoryArticleOf(report, selected, timeZone, {
          previousFileName: chosen.kind === "jumped" ? chosen.previousKey : undefined,
          onBack: goBack,
          onJump: (fileName) => {
            send({ kind: "jump", fileName, shownFileName: selected.fileName })
          },
        })
      : undefined

  return {
    open,
    content:
      view.kind === "known"
        ? {
            kind: "known",
            total: view.total,
            query,
            filter: view.filter,
            chips: view.chips,
            groups: view.groups,
            listId: LIST_ID,
            timeZone,
            activeOptionId: rows.find((row) => row.selected)?.optionId,
            article,
          }
        : view,
    frameRef,
    onClose: close,
    onQueryChange: changeQuery,
    onFilter: (filter) => {
      send({ kind: "filter", filter, shown })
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
      if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      if (event.key === "Escape" && query.trim() !== "") {
        event.preventDefault()
        changeQuery("")
      }
    },
  }
}

function initialBoardState(request: AutoMemoryBoardRequest): BoardState {
  return {
    request,
    query: queryOnOpen(request),
    filter: "all",
    chosen: chosenOnRequest(request),
    focusSignal: 0,
  }
}

/** 選択の移り方。描画中に出ている行（`BoardShownRow`）は、検索・絞り込みのときに動作が運ぶ。 */
function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.kind) {
    case "open":
      return {
        ...state,
        request: action.request,
        query: queryOnOpen(action.request),
        filter: "all",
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
    case "select":
      return { ...state, chosen: chosenRow(action.fileName) }
    case "jump":
      return {
        ...state,
        chosen: chosenJump(action.fileName, action.shownFileName),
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

function chosenOnRequest(request: AutoMemoryBoardRequest): BoardChosen {
  return chosenOnOpen(
    request.kind === "open" && request.focus.kind === "entry" ? request.focus.fileName : undefined,
  )
}

function queryOnOpen(request: AutoMemoryBoardRequest): string {
  return request.kind === "open" ? request.query : ""
}
