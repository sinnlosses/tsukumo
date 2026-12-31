// セッションの行のピン留めと題の付け直しと、それぞれを押せない理由。

import {
  FRAME_ERROR_REASON,
  SESSION_PIN_REFUSAL_REASON,
} from "../../../shared/frame-error-reason.ts"
import { sessionPinAvailability } from "../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import { useRestartRefused, useSession } from "../../stores/session.ts"
import type { SessionSwitcherRow } from "./session-switcher-row.ts"

export type SessionRowActions = {
  readonly setPinned: (sessionId: SessionId, pinned: boolean) => void
  /** 挿せないときだけ理由を返す。外すのはいつもできる。 */
  readonly pinRefusalTitle: (sessionId: SessionId) => string | undefined
  readonly rename: (sessionId: SessionId, title: string) => void
  /** 付け直せないときだけ理由を返す。 */
  readonly renameRefusalTitle: (row: SessionSwitcherRow) => string | undefined
}

export function useSessionRowActions(): SessionRowActions {
  const choices = useSession((session) => session.state.sessions)
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const restartRefused = useRestartRefused()

  return {
    setPinned: (sessionId, pinned) => {
      void dispatchAwaited((client) => client.session.setSessionPin({ sessionId, pinned }))
    },
    pinRefusalTitle: (sessionId) => {
      const availability = sessionPinAvailability(choices, sessionId)
      return availability === "pinnable" ? undefined : SESSION_PIN_REFUSAL_REASON[availability]
    },
    rename: (sessionId, title) => {
      void dispatchAwaited((client) => client.session.renameSession({ sessionId, title }))
    },
    renameRefusalTitle: (row) =>
      row.current && restartRefused ? FRAME_ERROR_REASON.sessionTitleBusy : undefined,
  }
}
