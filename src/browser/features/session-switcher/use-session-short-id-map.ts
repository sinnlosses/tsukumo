// 切り替え画面の短縮ID。現在の会話を先頭に、一覧の会話へ振る。
// 切り替え画面と同じ短縮IDを出す画面は、この hook を通す。

import { useSession } from "../../stores/session.ts"
import { shortSessionIds } from "./session-short-id.ts"

export function useSessionShortIdMap(): ReadonlyMap<string, string> {
  const sessions = useSession((session) => session.state.sessions)
  const currentSessionId = useSession((session) =>
    session.state.session.kind === "starting" ? undefined : session.state.session.sessionId,
  )
  return shortSessionIds([
    ...(currentSessionId === undefined ? [] : [currentSessionId]),
    ...sessions.map((session) => session.sessionId),
  ])
}
