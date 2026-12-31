// 題を押した一覧の中身のロジック（行・探す語・選んだ行・切り替え）。
// 開いているあいだだけ描く部品の中で呼ぶので、開き直すと語も選びも初めに戻る。

import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react"

import type { ReportArchiveId } from "../../../../../../../shared/session/report-archive.ts"
import type { SessionBrowserRow } from "../../../../../../features/session-switcher/session-browser-group.ts"
import {
  sessionMenuView,
  withCurrentSession,
  type SessionMenuView,
} from "../../../../../../features/session-switcher/session-menu-row.ts"
import {
  isSelectable,
  neighborSessionRow,
  selectionStepOf,
  sessionRowKey,
} from "../../../../../../features/session-switcher/session-row-selection.ts"
import type { SessionListRow } from "../../../../../../features/session-switcher/session-switcher-row.ts"
import {
  useSessionRowActions,
  type SessionRowActions,
} from "../../../../../../features/session-switcher/use-session-row-action.ts"
import { useSessionRows } from "../../../../../../features/session-switcher/use-session-row-list.ts"
import { useSessionSwitch } from "../../../../../../features/session-switcher/use-session-switch.ts"
import { selectArchivedReport } from "../../../../../../stores/screen.tsx"
import { useSessionSwitcherRequest } from "../../../../../../stores/session-switcher-request.ts"
import { nowEpochMilliseconds } from "../../../../../../utils/clock.ts"
import { isComposingKey } from "../../../../../../utils/composing-key.ts"
import type { SessionMenuModel } from "./use-session-menu.ts"

type SessionMenuPick = {
  readonly query: string
  readonly pickedKey?: string
}

export type SessionMenuList = {
  readonly query: string
  readonly onSearch: (query: string) => void
  readonly view: SessionMenuView
  /** 選んでいる行。開いた直後は無い。 */
  readonly picked?: SessionBrowserRow
  /** セッションの ID が分かる前（最初の依頼を送る前）に、いまの行の代わりに出す題。 */
  readonly startingTitle?: string
  /** 選ぶ。選んでいる行なら選びを外す。 */
  readonly onPick: (row: SessionListRow) => void
  /** 続けて2回押したら切り替える。行の一覧を囲む要素の `onClickCapture` に渡す。 */
  readonly onClickCapture: (event: MouseEvent) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  readonly blocked: boolean
  readonly blockedTitle?: string
  readonly onSwitch: (row: SessionListRow) => void
  /** 切り替え画面へ移る。一覧は閉じる。 */
  readonly onOpenBrowser: () => void
  /** 保存したレポートの画面へ移る。一覧は閉じる。 */
  readonly onOpenReport: (id: ReportArchiveId) => void
  readonly actions: SessionRowActions
}

export function useSessionMenuList({
  title,
  openedAt,
  reports,
  onClose,
}: Pick<SessionMenuModel, "title" | "openedAt" | "reports" | "onClose">): SessionMenuList {
  const [pick, setPick] = useState<SessionMenuPick>({ query: "" })
  const pressedKey = useRef<string>(undefined)
  const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
  const { rows: listed, shortIds, currentSessionId } = useSessionRows(true, openedAt, reports)
  const rows =
    currentSessionId === undefined
      ? listed
      : withCurrentSession(listed, {
          sessionId: currentSessionId,
          shortId: shortIds.get(currentSessionId) ?? "",
          title,
          openedAt,
        })
  const view = sessionMenuView(rows, pick.query)
  const selectable = view.rows.filter(isSelectable)
  const picked = selectable.find((row) => sessionRowKey(row) === pick.pickedKey)
  const switching = useSessionSwitch(rows.filter((row) => row.kind === "session"))
  const actions = useSessionRowActions()

  const onSwitch = (row: SessionListRow): void => {
    if (row.kind === "session") {
      switching.switchSession(row.sessionId, onClose)
    }
  }

  const move = (step: -1 | 1): void => {
    const next =
      picked === undefined
        ? selectable.at(step === 1 ? 0 : -1)
        : neighborSessionRow(view.rows, sessionRowKey(picked), step)
    if (next !== undefined) {
      setPick({ ...pick, pickedKey: sessionRowKey(next) })
    }
  }

  return {
    query: pick.query,
    onSearch: (query) => {
      setPick({ query })
    },
    view,
    picked,
    startingTitle: currentSessionId === undefined && pick.query.trim() === "" ? title : undefined,
    onPick: (row) => {
      if (!isSelectable(row)) {
        return
      }
      const key = sessionRowKey(row)
      pressedKey.current = key
      setPick({ query: pick.query, pickedKey: key === pick.pickedKey ? undefined : key })
    },
    onClickCapture: (event) => {
      // 1回目で上の行のまとめが閉じると行がずれ、2回目は別の要素に当たる。押した先でなく、1回目に押した行へ切り替える。
      const pressed = rows.find((row) => sessionRowKey(row) === pressedKey.current)
      if (event.detail <= 2) {
        pressedKey.current = undefined
      }
      if (event.detail === 2 && pressed !== undefined) {
        event.stopPropagation()
        onSwitch(pressed)
      }
    },
    onKeyDown: (event) => {
      if (isComposingKey(event.nativeEvent)) {
        return
      }
      const step = selectionStepOf(event)
      if (step !== 0) {
        event.preventDefault()
        move(step)
      }
      if (event.key === "Enter" && picked !== undefined) {
        event.preventDefault()
        onSwitch(picked)
      }
    },
    blocked: switching.blocked,
    blockedTitle: switching.blockedTitle,
    onSwitch,
    onOpenBrowser: () => {
      openSwitcher(nowEpochMilliseconds())
    },
    onOpenReport: (id) => {
      onClose()
      selectArchivedReport(id, "")
    },
    actions,
  }
}
