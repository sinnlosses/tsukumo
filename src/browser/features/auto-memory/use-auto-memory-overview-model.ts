// 記憶の概要の状態。探す語・↑↓ で選んでいる位置・索引に無いファイルの畳みを持ち、行とサイドシートをつなぐ。
// 探す欄（見出しの帯）と概要（区画の中身）は別の場所に描かれるので、両方が読む状態をここに集める。
// 狭い画面にはサイドシートが無いので、行と Enter は記憶の一覧モードをその1件を選んで開く。
//
// サイドシートを開いてもフォーカスは押した行に残り、↑↓・Esc・Alt+← は概要の器（`rootRef`）が受ける。

import { useId, useRef, useState, type KeyboardEvent, type RefObject } from "react"

import { useExternalSync } from "../../hooks/use-external-sync.ts"
import { usePhoneWidth } from "../../hooks/use-phone-width.ts"
import { useAutoMemoryBoardRequest } from "../../stores/auto-memory-board-request.ts"
import { useComposerFocus } from "../../stores/composer-focus.ts"
import { useSideSheet } from "../../stores/side-sheet.ts"
import { localTimeZoneId } from "../../utils/clock.ts"
import {
  autoMemoryOverviewOf,
  autoMemoryRowsOf,
  type AutoMemoryOverview,
} from "./domain/auto-memory-overview.ts"
import { autoMemoryRowDomId } from "./domain/auto-memory-row-dom-id.ts"
import { useAutoMemorySearchQuery } from "./stores/auto-memory-search-query.ts"
import { useAutoMemory } from "./use-auto-memory.ts"

export type AutoMemoryOverviewModel = {
  readonly overview: AutoMemoryOverview
  readonly query: string
  /** 行の更新日を読むタイムゾーン。 */
  readonly timeZone: string
  readonly unindexedOpen: boolean
  /** 選んでいる行の名前。選びが無ければ無い。 */
  readonly activeFileName?: string
  /** 探す欄の `aria-activedescendant`。 */
  readonly activeRowDomId?: string
  /** サイドシートで開いている記憶。 */
  readonly openFileName?: string
  readonly matchCount: number
  readonly listId: string
  readonly onOpenRow: (fileName: string) => void
  readonly onToggleUnindexed: () => void
  readonly onQueryChange: (query: string) => void
  readonly onSearchKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  readonly onListKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

/** `rootRef` は概要の器に付ける。モデルに入れると、モデルを読むたびに ref を描画中に読むことになる。 */
export function useAutoMemoryOverviewModel(): {
  readonly model: AutoMemoryOverviewModel
  readonly rootRef: RefObject<HTMLDivElement | null>
} {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const report = useAutoMemory({ enabled: true })
  const query = useAutoMemorySearchQuery((state) => state.query)
  const setQuery = useAutoMemorySearchQuery((state) => state.setQuery)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [unindexedOpen, setUnindexedOpen] = useState(false)
  const requestFocus = useComposerFocus((state) => state.requestFocus)
  const sheet = useSideSheet((state) => state.sheet)
  const openMemory = useSideSheet((state) => state.openMemory)
  const toggleMemory = useSideSheet((state) => state.toggleMemory)
  const stepSheet = useSideSheet((state) => state.step)
  const backSheet = useSideSheet((state) => state.back)
  const closeSheet = useSideSheet((state) => state.close)
  const setOrder = useSideSheet((state) => state.setOrder)
  const openEntry = useAutoMemoryBoardRequest((state) => state.openEntry)
  const phone = usePhoneWidth()

  const overview = autoMemoryOverviewOf(report, query)
  const shownNames = autoMemoryRowsOf(overview, unindexedOpen).map((entry) => entry.fileName)
  const activeFileName = shownNames[activeIndex]
  const openFileName = sheet.kind === "memory" ? sheet.fileName : undefined
  const searching = overview.kind === "search"

  // 並びの配列は描画のたびに作り直るので、字に畳んで変わったときだけ書く。
  const orderKey = shownNames.join("\n")
  useExternalSync(() => {
    setOrder("memory", orderKey === "" ? [] : orderKey.split("\n"))
  }, [orderKey, setOrder])

  const focusRow = (fileName: string): void => {
    rootRef.current?.ownerDocument.getElementById(autoMemoryRowDomId(fileName))?.focus()
  }

  const onOpenRow = (fileName: string): void => {
    if (phone) {
      openEntry(fileName, query)
    } else {
      toggleMemory(fileName)
    }
  }

  const onQueryChange = (next: string): void => {
    setQuery(next)
    setActiveIndex(next.trim() === "" ? -1 : 0)
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) {
      return
    }
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        const nextIndex = movedIndex(
          activeIndex,
          event.key === "ArrowDown" ? 1 : -1,
          shownNames.length,
        )
        setActiveIndex(nextIndex)
        const nextName = shownNames[nextIndex]
        if (openFileName !== undefined && nextName !== undefined) {
          openMemory(nextName)
        }
        return
      }
      case "Enter":
        if (activeFileName !== undefined) {
          event.preventDefault()
          onOpenRow(activeFileName)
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
    if (
      openFileName === undefined ||
      event.nativeEvent.isComposing ||
      event.metaKey ||
      event.ctrlKey
    ) {
      return
    }
    if (event.altKey) {
      if (
        event.key === "ArrowLeft" &&
        sheet.kind === "memory" &&
        sheet.previousFileName !== undefined
      ) {
        event.preventDefault()
        backSheet()
      }
      return
    }
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        const next =
          shownNames[shownNames.indexOf(openFileName) + (event.key === "ArrowDown" ? 1 : -1)]
        if (next !== undefined && shownNames.includes(openFileName)) {
          focusRow(next)
        }
        stepSheet(event.key === "ArrowDown" ? 1 : -1)
        return
      }
      case "Escape":
        event.preventDefault()
        focusRow(openFileName)
        closeSheet()
        return
      default:
        return
    }
  }

  const model: AutoMemoryOverviewModel = {
    overview,
    query,
    timeZone: localTimeZoneId(),
    unindexedOpen,
    ...(activeFileName === undefined
      ? {}
      : { activeFileName, activeRowDomId: autoMemoryRowDomId(activeFileName) }),
    ...(openFileName === undefined ? {} : { openFileName }),
    matchCount: shownNames.length,
    listId,
    onOpenRow,
    onToggleUnindexed: () => {
      const openUnindexed =
        overview.kind === "browse" &&
        overview.unindexed.some((entry) => entry.fileName === openFileName)
      if (unindexedOpen && openUnindexed) {
        closeSheet()
      }
      setUnindexedOpen(!unindexedOpen)
    },
    onQueryChange,
    onSearchKeyDown,
    onListKeyDown,
  }
  return { model, rootRef }
}

/** ↑↓ で選びを1つ動かす。選びが並びの外のときの ↓ は先頭、↑ は末尾。端で止まる。 */
function movedIndex(index: number, delta: 1 | -1, length: number): number {
  if (length === 0) {
    return -1
  }
  if (index < 0 || index >= length) {
    return delta === 1 ? 0 : length - 1
  }
  return Math.min(Math.max(index + delta, 0), length - 1)
}
