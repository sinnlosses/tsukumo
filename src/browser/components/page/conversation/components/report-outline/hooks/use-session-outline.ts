// 左の札の側の切り替えとセッション側のロジック。
// 行はこの作業ツリーのピンと今日・昨日（切り替え画面と同じ材料）。
// 行を押すと札の右隣に詳細を開き、同じ行をもう一度押すと閉じる。切り替えるのは詳細のボタンとピンの行の ↩ だけ。
// 使用中の取得は、セッション側を出しているあいだだけ聞く。

import { useState } from "react"

import {
  FRAME_ERROR_REASON,
  SESSION_PIN_REFUSAL_REASON,
} from "../../../../../../../shared/frame-error-reason.ts"
import {
  sessionPinAvailability,
  type SessionPinRefusal,
} from "../../../../../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import type { SessionReportSummary } from "../../../../../../../shared/session/session-report-index.ts"
import { characterFaceInfo } from "../../../../../../domain/character-face.ts"
import type { SessionSwitcherRow } from "../../../../../../features/session-switcher/session-switcher-row.ts"
import { useFirstTurnTitle } from "../../../../../../features/session-switcher/use-first-turn-title.ts"
import type { SessionDigestView } from "../../../../../../features/session-switcher/use-session-digest.ts"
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
  readonly blocked: boolean
  readonly blockedTitle?: string
  readonly onSwitch: () => void
  /** ピンでない行は挿し、ピンの行は外す。 */
  readonly onTogglePin: () => void
  /** 挿せないときだけ理由を持つ。外すのはいつもできる。 */
  readonly pinRefusalTitle?: string
  readonly onRename: (title: string) => void
  /** 付け直せないとき（いまの行で、切り替えを断る間）だけ理由を持つ。 */
  readonly renameRefusalTitle?: string
  readonly onClose: () => void
}

/** 行の右端の口（ピンの行の ↩ と、ピンでない行の挿す口）が呼ぶ手。 */
export type SessionRowActions = {
  /** 詳細を経ずにそのセッションへ切り替える。 */
  readonly returnTo: (sessionId: SessionId) => void
  /** 切り替えを断る間（`restartRefused`）だけ理由を持つ。 */
  readonly blockedTitle?: string
  readonly pin: (sessionId: SessionId, pinned: boolean) => void
  /** 挿せるか、挿せない理由（`sessionPinAvailability`。上限は画面で数え直さない）。 */
  readonly pinAvailability: (sessionId: SessionId) => "pinnable" | SessionPinRefusal
}

export type SessionOutlineModel = {
  readonly side: OutlineSide
  readonly onSelectSide: (side: OutlineSide) => void
  readonly sections: readonly SessionOutlineSection[]
  readonly count: number
  readonly rowActions: SessionRowActions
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

// 詳細が行の題を付け直す欄の初期値に使うので、索引を渡すとタスクの題がセッションの題として書かれうる。
const NO_REPORTS: readonly SessionReportSummary[] = []

/** `collapsed` は札を畳んでいるか。畳むと詳細も閉じる。 */
export function useSessionOutline(collapsed: boolean): SessionOutlineModel {
  const side = useOutlineSide((state) => state.side)
  const shownAt = useOutlineSide((state) => state.shownAt)
  const selectSide = useOutlineSide((state) => state.selectSide)
  const firstTurnTitle = useFirstTurnTitle()
  const [mountedAt] = useState(nowEpochMilliseconds)
  const at = shownAt ?? mountedAt
  const { rows, shortIds, currentSessionId, currentChoice } = useSessionRows(
    side === "sessions",
    at,
    NO_REPORTS,
  )
  const switcherOpen = useSessionSwitcherRequest((state) => state.open)
  const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
  const character = useSession((session) => session.state.character)
  const choices = useSession((session) => session.state.sessions)
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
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
  const rowActions: SessionRowActions = {
    returnTo: (sessionId) => {
      switching.switchSession(sessionId, () => {
        setDetailOpen(false)
      })
    },
    blockedTitle: switching.blockedTitle,
    pin: (sessionId, pinned) => {
      void dispatchAwaited((client) => client.session.setSessionPin({ sessionId, pinned }))
    },
    pinAvailability: (sessionId) => sessionPinAvailability(choices, sessionId),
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
        blocked: switching.blocked,
        blockedTitle: switching.blockedTitle,
        onSwitch: () => {
          rowActions.returnTo(opened.sessionId)
        },
        onTogglePin: () => {
          rowActions.pin(opened.sessionId, opened.pin === undefined)
        },
        ...pinRefusalOf(rowActions.pinAvailability(opened.sessionId)),
        onRename: (title) => {
          void dispatchAwaited((client) =>
            client.session.renameSession({ sessionId: opened.sessionId, title }),
          )
        },
        ...(opened.current &&
          switching.blocked && { renameRefusalTitle: FRAME_ERROR_REASON.sessionTitleBusy }),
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

function pinRefusalOf(
  availability: "pinnable" | SessionPinRefusal,
): Pick<SessionDetailModel, "pinRefusalTitle"> {
  return availability === "pinnable"
    ? {}
    : { pinRefusalTitle: SESSION_PIN_REFUSAL_REASON[availability] }
}
