// セッション一覧の行を、セッションの状態と保存したレポートの索引から組み立てる。
// 「今日」の基準 `at` は呼ぶ側が渡す（開いた時刻を固定したい画面と、出した時刻を持つ札で違う）。

import type { SessionChoice } from "../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionReportSummary } from "../../../shared/session/session-report-index.ts"
import { turnTitle } from "../../domain/main-view/turn-title.ts"
import { mainViewTurnsOf } from "../../stores/main-view-turn.ts"
import { currentSessionIdOf, useSession } from "../../stores/session.ts"
import { localTimeZoneId } from "../../utils/clock.ts"
import { sessionListRows, type SessionSwitcherRow } from "./session-switcher-row.ts"
import { useOccupiedSessions } from "./use-occupied-session-list.ts"
import { useSessionShortIdMap } from "./use-session-short-id-map.ts"

type SessionRows = {
  readonly rows: readonly SessionSwitcherRow[]
  readonly shortIds: ReadonlyMap<string, string>
  readonly currentSessionId?: SessionId
  readonly currentChoice?: SessionChoice
  readonly timeZone: string
}

/** 切り替え先にできる行だけを返す（レポートだけの行は落とす）。 */
export function useSessionRows(
  open: boolean,
  at: number,
  reports: readonly SessionReportSummary[],
): SessionRows {
  const sessions = useSession((session) => session.state.sessions)
  const currentSessionId = useSession(currentSessionIdOf)
  const chatMode = useSession((session) => session.state.chatMode)
  const firstTurnTitle = useSession((session) => {
    const first = open ? mainViewTurnsOf(session.state)[0] : undefined
    return first === undefined ? undefined : turnTitle(first)
  })
  const occupied = useOccupiedSessions(open)

  const shortIds = useSessionShortIdMap()
  const timeZone = localTimeZoneId()
  const rows = sessionListRows({
    sessions,
    reports,
    currentSessionId,
    firstTurnTitle,
    occupied,
    shortIds,
    chatMode,
    at,
    timeZone,
  }).filter((row) => row.kind === "session")
  const currentChoice = sessions.find((session) => session.sessionId === currentSessionId)
  return { rows, shortIds, currentSessionId, currentChoice, timeZone }
}
