// 選んでいるセッションの中身の手続き。形は `sessionDigestContract`。
// 照合は束ねる側のミドルウェアが済ませている。
// どのIDなら読んでよいかは読み口（`readSessionDigest`）が決めるので、ここでは絞らない。

import { implement } from "@orpc/server"

import { sessionDigestContract } from "../../../shared/contract/session-digest.ts"
import type { SessionDigest } from "../../../shared/session/session-digest.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionTurnList } from "../../../shared/session/session-turn-list.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。 */
export type SessionDigestProcedurePorts = {
  /** セッション1件の中身。セッションが繋がるまでは「読めない」を返す。 */
  readonly readSessionDigest: (sessionId: SessionId) => Promise<SessionDigest>
  /** 依頼と結論の並び。セッションが繋がるまでは「読めない」を返す。 */
  readonly readSessionTurns: (sessionId: SessionId) => Promise<SessionTurnList>
}

export function sessionDigestProcedure(ports: SessionDigestProcedurePorts) {
  const procedure = implement(sessionDigestContract)
  return procedure.router({
    // 読めなかった回は「読めない」をそのまま配る（画面は右の欄を空にするだけ。失敗のエラーにはしない）。
    read: procedure.read.handler(({ input }) => ports.readSessionDigest(input.sessionId)),
    turns: procedure.turns.handler(({ input }) => ports.readSessionTurns(input.sessionId)),
  })
}
