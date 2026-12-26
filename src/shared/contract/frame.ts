// 押し出しの購読（セッション1件のフレームと、全セッションの概況）と、その通り道の生存確認の契約。
// コマンドではないので断る条件（`meta`）を持たず、番号のヘッダで1件へ向ける束（`commandContract`）にも入れない。

import { eventIterator, oc, type } from "@orpc/contract"
import { z } from "zod"

import { COMMAND_ERRORS } from "../command.ts"
import type { ServerFrame } from "../frame.ts"
import type { SessionOverviewChange } from "../session/session-overview.ts"
import { sessionSlotSchema } from "../session/session-slot.ts"

export const frameContract = {
  /**
   * `slot` の番号のセッション1件の購読。番号が欠けていれば並びの先頭の件を流し、指す件が無ければ `REFUSED`。
   * 最初の1つは必ず `hello`（いまの姿の snapshot）で、以後 `events`（と、起こし直したときの `hello`・開発中の `refresh`）が届いた順に流れる。
   * 切れたらつなぎ直して呼び直し、新しい `hello` で状態を置き換える。
   * 閉じた件の購読もサーバからは終えない。
   *
   * 出力はサーバでは検証しない（`type` は型だけを運ぶ）。封筒を zod で見るのは受け取るブラウザの1箇所（`parseServerFrame`）。
   *
   * この名前（`frame.subscribe`）と `hello` の封筒は版をまたいで変えず、番号の無い呼び出しにも `hello` を返す。
   * 古いタブが新しいプロセスへつなぎ直したとき、`hello` の `protocolVersion` を読めることが「読み込み直してください」を出す唯一の道だから。
   */
  subscribe: oc
    .errors(COMMAND_ERRORS)
    .input(z.object({ slot: sessionSlotSchema.optional() }).optional())
    .output(eventIterator(type<ServerFrame>())),
  /**
   * 全セッションの概況の購読。番号を持たず、ディスクにも書かない。
   * 最初の1つは必ず `all` で、以後の変化が順に流れる。0件でも終えない。
   *
   * {@link subscribe} のフレームに混ぜないのは、購読する件を替えるあいだも概況を途切れさせないため。
   */
  overviews: oc.output(eventIterator(type<SessionOverviewChange>())),
  /** 生存確認。サーバは何もせずすぐ返す。 */
  ping: oc.output(z.void()),
}
