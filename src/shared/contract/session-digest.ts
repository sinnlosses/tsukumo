// 選んでいるセッションの中身の手続きの契約。
//
// 一覧（`sessions-changed`）には軽いもの（ID・見出し・時刻）だけを載せ、transcript を読まないと
// 出せないもの（依頼の数・要約・最後のセリフ）は、切り替え画面で選んだ1件の分だけここで取りに来る。
// 配るのは切り替え先の一覧に載ったセッションと、いま出しているセッションの分だけ。

import { oc } from "@orpc/contract"
import { z } from "zod"

import { sessionDigestSchema } from "../session/session-digest.ts"
import { sessionIdSchema } from "../session/session-id.ts"
import { sessionTurnListSchema } from "../session/session-turn-list.ts"

export const sessionDigestContract = {
  /** セッション1件の中身。読めなかった・一覧に無いIDは `unavailable`（失敗のエラーにはしない）。 */
  read: oc.input(z.object({ sessionId: sessionIdSchema })).output(sessionDigestSchema),
  /**
   * セッション1件の依頼の1行目と結論の1文の並び。`unavailable` の扱いは `read` と同じで、休止中も `unavailable`。
   * `read` は開いていないセッションにも呼ぶので、依頼の文面はそちらに足さずに分ける。
   */
  turns: oc.input(z.object({ sessionId: sessionIdSchema })).output(sessionTurnListSchema),
}
