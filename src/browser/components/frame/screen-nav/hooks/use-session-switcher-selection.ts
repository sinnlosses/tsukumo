// 切り替え画面の並べ方と選びの状態と、探す欄のキー操作。
// 開くたびに作り直す部品の中で呼ぶので、閉じて開き直すとどれも初めに戻る。

import { useReducer, type KeyboardEvent } from "react"

import type { SessionId } from "../../../../../shared/session/session-id.ts"
import {
  browserGroups,
  type SessionBrowserFilter,
  type SessionBrowserRow,
  type SessionBrowserView,
} from "../../../../features/session-switcher/session-browser-group.ts"
import {
  isSelectable,
  neighborSessionRow,
  selectedSessionRow,
  sessionRowKey,
} from "../../../../features/session-switcher/session-row-selection.ts"
import type { SessionListRow } from "../../../../features/session-switcher/session-switcher-row.ts"
import { isComposingKey } from "../../../../utils/composing-key.ts"
import {
  extendedLimit,
  nextSessionBrowse,
  openedSessionBrowse,
  UNFILTERED,
  type SessionBrowse,
} from "../domain/session-browse.ts"

export type SessionSwitcherSelection = {
  readonly filter: SessionBrowserFilter
  readonly onNarrow: (change: Partial<SessionBrowserFilter>) => void
  readonly view: SessionBrowserView
  /** 選んでいる行。絞った結果が0件なら無い。 */
  readonly selected?: SessionBrowserRow
  readonly onSelect: (row: SessionListRow) => void
  /** 描く行を増やす。選びは動かさない。 */
  readonly onExtend: () => void
  /** 狭い画面で描いているほう。 */
  readonly pane: SessionBrowse["pane"]
  readonly onReturn: () => void
  /** 探す欄のキー操作（↑↓ か Ctrl+P / Ctrl+N で選び、Enter で切り替える。Esc は `<dialog>` が閉じる）。 */
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

export function useSessionSwitcherSelection(
  allRows: readonly SessionListRow[],
  onSwitch: (sessionId: SessionId) => void,
  chosen?: SessionId,
): SessionSwitcherSelection {
  const [browse, send] = useReducer(nextSessionBrowse, { allRows, chosen }, openedOn)
  const view = browserGroups(allRows, browse, browse.limit)
  const selected = selectedSessionRow(view.rows, browse.pickedKey)
  const selectedKey = selected === undefined ? undefined : sessionRowKey(selected)

  const move = (step: 1 | -1): void => {
    if (selectedKey === undefined) {
      return
    }
    const next = neighborSessionRow(view.rows, selectedKey, step)
    if (next !== undefined) {
      send({ kind: "moved", key: sessionRowKey(next) })
      return
    }
    if (step === 1 && view.remainingCount > 0) {
      const extended = browserGroups(allRows, browse, extendedLimit(browse))
      const following = neighborSessionRow(extended.rows, selectedKey, step)
      send({
        kind: "extended",
        key: following === undefined ? selectedKey : sessionRowKey(following),
      })
    }
  }

  return {
    filter: browse,
    onNarrow: (change) => {
      send({ kind: "narrowed", change })
    },
    view,
    selected,
    onSelect: (row) => {
      if (isSelectable(row)) {
        send({ kind: "picked", key: sessionRowKey(row) })
      }
    },
    onExtend: () => {
      send({ kind: "extended", key: selectedKey })
    },
    pane: browse.pane,
    onReturn: () => {
      send({ kind: "returned" })
    },
    onKeyDown: (event) => {
      if (isComposingKey(event.nativeEvent)) {
        return
      }
      if (event.key === "ArrowDown" || (event.ctrlKey && !event.metaKey && event.key === "n")) {
        event.preventDefault()
        move(1)
      }
      if (event.key === "ArrowUp" || (event.ctrlKey && !event.metaKey && event.key === "p")) {
        event.preventDefault()
        move(-1)
      }
      if (event.key === "Enter" && selected?.kind === "session") {
        event.preventDefault()
        onSwitch(selected.sessionId)
      }
    },
  }
}

/** 開いた直後は、渡された会話（一覧に無ければ既定の選び）を選ぶ。 */
function openedOn(opened: {
  readonly allRows: readonly SessionListRow[]
  readonly chosen?: SessionId
}): SessionBrowse {
  const { rows } = browserGroups(opened.allRows, UNFILTERED, Infinity)
  const picked = selectedSessionRow(rows, opened.chosen)
  return picked === undefined
    ? openedSessionBrowse({ index: 0 })
    : openedSessionBrowse({ pickedKey: sessionRowKey(picked), index: rows.indexOf(picked) })
}
