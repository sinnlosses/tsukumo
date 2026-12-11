// レポートの本文で選んだ語を「読みにくい語」として登録する・外す手続きの契約。読むのは `/rpc`、書くのは `/ws` のコマンド。
// コマンドの結果は応答で返す（イベントにしない。押した帯だけが結果を出し、状態にも記録にも残さない）。

import { oc } from "@orpc/contract"
import { z } from "zod"

import { commandBase } from "../command.ts"

/** 届く語の字数の上限。登録できる語の判定は手続きが `isUserPlainWordSpelling` で行い、ここは大きすぎる入力だけを門前で落とす。 */
const MAX_USER_PLAIN_WORD_INPUT_LENGTH = 64

const wordInputSchema = z.object({
  word: z.string().min(1).max(MAX_USER_PLAIN_WORD_INPUT_LENGTH),
})

export const userPlainWordContract = {
  /** 保存先にある語（登録できない行と重複を畳んだ後）。 */
  list: oc.output(z.array(z.string())),
}

export const userPlainWordCommandContract = {
  /**
   * 語を登録し、新しく登録したか登録済みだったかを返す。
   * 断るのは、登録できる語でないとき、登録できる語の数が上限に達したとき、保存先に書けないとき。
   */
  register: commandBase
    .input(wordInputSchema)
    .output(z.object({ outcome: z.enum(["registered", "duplicate"]) })),
  /**
   * 語の行をすべて保存先から除き、外したか登録されていなかったかを返す。
   * 断るのは、登録できる語でないとき、保存先に書けないとき。
   */
  unregister: commandBase
    .input(wordInputSchema)
    .output(z.object({ outcome: z.enum(["unregistered", "absent"]) })),
}
