// 左の札の側の切り替えとセッション側のロジック。
// 行はこの作業ツリーのピンと今日・昨日（切り替え画面と同じ材料）。
// 行を押すと札の右隣に詳細を開き、同じ行をもう一度押すと閉じる。切り替えるのは詳細のボタンとピンの行の ↩ だけ。
// 使用中の取得は、セッション側を出しているあいだだけ聞く。

import { useState } from "react"

import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import type { SessionReportSummary } from "../../../../../../../shared/session/session-report-index.ts"
import { characterFaceInfo } from "../../../../../../domain/character-face.ts"
import type { SessionSwitcherRow } from "../../../../../../features/session-switcher/session-switcher-row.ts"
import { useFirstTurnTitle } from "../../../../../../features/session-switcher/use-first-turn-title.ts"
import type { SessionDigestView } from "../../../../../../features/session-switcher/use-session-digest.ts"
import {
  useSessionRowActions,
  type SessionRowActions,
} from "../../../../../../features/session-switcher/use-session-row-action.ts"
import { useSessionRows } from "../../../../../../features/session-switcher/use-session-row-list.ts"
import { useSessionSelection } from "../../../../../../features/session-switcher/use-session-selection.ts"
import { useSessionSwitch } from "../../../../../../features/session-switcher/use-session-switch.ts"
import { useSessionSwitcherRequest } from "../../../../../../stores/session-switcher-request.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { nowEpochMilliseconds } from "../../../../../../utils/clock.ts"
import { useOutlineSide, type OutlineSide } from "../../../stores/outline-side.ts"
import { sessionOutline, type SessionOutlineSection } from "../domain/session-outline-row.ts"
import { useSessionDetailPop, type SessionDetailPop } from "./use-session-detail-pop.ts"

/** 開いている詳細。 */
export type SessionDetailModel = {
  readonly row: SessionSwitcherRow
  readonly digest: SessionDigestView
  readonly characterName: string
  readonly faceUrl?: string
  readonly actions: SessionRowActions
  readonly blocked: boolean
  readonly blockedTitle?: string
  readonly onSwitch: () => void
  readonly onClose: () => void
}

/** 行の右端の口（ピンの行の ↩ と、ピンでない行の挿す口）が呼ぶ手。 */
export type SessionOutlineRowActions = SessionRowActions & {
  /** 詳細を経ずにそのセッションへ切り替える。 */
  readonly returnTo: (sessionId: SessionId) => void
  /** 切り替えを断る間（`restartRefused`）だけ理由を持つ。 */
  readonly blockedTitle?: string
}

export type SessionOutlineModel = {
  readonly side: OutlineSide
  readonly onSelectSide: (side: OutlineSide) => void
  readonly sections: readonly SessionOutlineSection[]
  readonly count: number
  readonly rowActions: SessionOutlineRowActions
  /** 詳細を開いている行の鍵。開いていないあいだは空。 */
  readonly selectedKey: string
  readonly onSelectRow: (key: string) => void
  /** 開いている詳細。開いていないあいだは無い。 */
  readonly detail?: SessionDetailModel
  /** 開いている詳細の行を、使用中を飛ばして前後へ動かす。 */
  readonly onMove: (step: number) => void
  readonly pop: SessionDetailPop
  readonly onOpenSwitcher: () => void
}

const NO_REPORTS: readonly SessionReportSummary[] = []

/** `collapsed` は札を畳んでいるか。畳むと詳細も閉じる。 */
export function useSessionOutline(collapsed: boolean): SessionOutlineModel {
  const side = useOutlineSide((state) => state.side)
  const shownAt = useOutlineSide((state) => state.shownAt)
  const selectSide = useOutlineSide((state) => state.selectSide)
  const firstTurnTitle = useFirstTurnTitle()
  const [mountedAt] = useState(nowEpochMilliseconds)
  const at = shownAt ?? mountedAt
  const listed = useSessionRows(side === "sessions", at, NO_REPORTS)
  const { shortIds, currentSessionId, currentChoice } = listed
  const rows = listed.rows.filter((row) => row.kind === "session")
  const switcherOpen = useSessionSwitcherRequest((state) => state.open)
  const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
  const character = useSession((session) => session.state.character)
  const actions = useSessionRowActions()
  const switching = useSessionSwitch(rows)
  const [detailOpen, setDetailOpen] = useState(false)
  const { sections, count, detailRows } = sessionOutline({
    rows,
    currentSessionId,
    currentHeading: currentChoice?.heading,
    firstTurnTitle,
    currentShortId: currentSessionId === undefined ? undefined : shortIds.get(currentSessionId),
    at,
  })
  const selection = useSessionSelection(detailRows)

  const detailVisible = side === "sessions" && !collapsed && !switcherOpen
  if (detailOpen && !detailVisible) {
    setDetailOpen(false)
  }
  const opened = detailOpen && detailVisible ? selection.selected : undefined
  const face = characterFaceInfo(character)
  const pop = useSessionDetailPop(opened !== undefined, opened?.sessionId ?? "")
  const rowActions: SessionOutlineRowActions = {
    ...actions,
    returnTo: (sessionId) => {
      switching.switchSession(sessionId, () => {
        setDetailOpen(false)
      })
    },
    blockedTitle: switching.blockedTitle,
  }

  return {
    side,
    onSelectSide: (next) => {
      selectSide(next, nowEpochMilliseconds())
    },
    sections,
    count,
    rowActions,
    selectedKey: opened?.sessionId ?? "",
    onSelectRow: (key) => {
      if (opened?.sessionId === key) {
        setDetailOpen(false)
        return
      }
      const target = detailRows.find((row) => row.sessionId === key)
      if (target !== undefined) {
        selection.select(target.sessionId)
        setDetailOpen(true)
      }
    },
    ...(opened !== undefined && {
      detail: {
        row: opened,
        digest: selection.digest,
        characterName: face.alt,
        ...(face.url !== undefined && { faceUrl: face.url }),
        actions,
        blocked: switching.blocked,
        blockedTitle: switching.blockedTitle,
        onSwitch: () => {
          rowActions.returnTo(opened.sessionId)
        },
        onClose: () => {
          setDetailOpen(false)
        },
      },
    }),
    onMove: selection.move,
    pop,
    onOpenSwitcher: () => {
      openSwitcher(nowEpochMilliseconds())
    },
  }
}
