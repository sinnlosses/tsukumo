// 会話の更新のあとに tsukumo が送り直した依頼を見分ける。

import type { SessionEvent } from "../../../shared/session/session-event.ts"

/** 送り直した依頼か。利用者の発言を数える・残す読み手は、これを除く。 */
export function isResentRequest(event: SessionEvent): boolean {
  return event.kind === "request" && event.resent === true
}
