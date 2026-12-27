// レジストリにセッションを加える・閉じる・全件ごとサーバを終える・起こし直す手続きの契約。
// どれか1件の状態で断るものではないので `meta` を持たず、番号のヘッダで1件へ向ける束（`commandContract`）にも入れない。

import { oc } from "@orpc/contract"
import { z } from "zod"

import { COMMAND_ERRORS } from "../command.ts"
import { sessionSlotSchema } from "../session/session-slot.ts"

/** `reason` は組み立ての失敗の出力か、新しいサーバのログのパス。起動トークン・環境の値・会話を混ぜない。 */
const restartFailureSchema = z.object({ reason: z.string() })

export type RestartFailure = Readonly<z.infer<typeof restartFailureSchema>>

export const sessionRegistryContract = {
  /**
   * 新規のセッションを1件起こして並びの末尾に加え、その番号を返す。
   * `cwd` は、レジストリにある件の cwd と同じ文字列か、`worktree.list` にあるレーンでない作業ツリーのパスだけを受ける。
   * 環境は、同じ `cwd` の件があってもサーバを起動したときのものを渡す（ほかの端末が頼んだ件の環境を写さない）。
   */
  add: oc
    .errors(COMMAND_ERRORS)
    .input(z.object({ cwd: z.string().min(1) }))
    .output(sessionSlotSchema),
  /** 番号の指す1件をレジストリから外して閉じる。最後の1件も閉じられる。 */
  close: oc
    .errors(COMMAND_ERRORS)
    .input(z.object({ slot: sessionSlotSchema }))
    .output(z.void()),
  /** 保存から戻せなかった1件の行を消し、保存からも外す。戻す途中の件と、並んでいる件は断る。 */
  dismissRestoration: oc
    .errors(COMMAND_ERRORS)
    .input(z.object({ slot: sessionSlotSchema }))
    .output(z.void()),
  /** 全件を閉じてサーバを終える。答えは終わる前に返り、そのあと接続が切れる。 */
  stopServer: oc.output(z.void()),
  /**
   * 組み立て直した新しいサーバへ引き継いで、いまのサーバを終える。
   * 答えが返るのは引き継げなかったときだけで、引き継ぐと答えずに接続が切れる。
   */
  restartServer: oc.output(restartFailureSchema),
}
