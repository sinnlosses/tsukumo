// レジストリにセッションを加える・閉じる手続きの契約。
// どれか1件の状態で断るものではないので `meta` を持たず、番号のヘッダで1件へ向ける束（`commandContract`）にも入れない。

import { oc } from "@orpc/contract"
import { z } from "zod"

import { COMMAND_ERRORS } from "../command.ts"
import { sessionSlotSchema } from "../session/session-slot.ts"

export const sessionRegistryContract = {
  /**
   * 新規のセッションを1件起こして並びの末尾に加え、その番号を返す。
   * `cwd` は、レジストリにある件の cwd と同じ文字列か、`worktree.list` にあるレーンでない作業ツリーのパスだけを受ける。
   * レジストリにある件と同じなら、作業場所（引き継ぐ環境を含む）もその件のものを使う。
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
}
