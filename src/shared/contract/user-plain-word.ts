// レポートの本文で選んだ語を「読みにくい語」として登録するコマンドの契約。
// 結果は応答で返す（イベントにしない。押した帯だけが結果を出し、状態にも記録にも残さない）。

import { z } from "zod"

import { commandBase } from "../command.ts"

/** 届く語の字数の上限。登録できる語の判定は手続きが `isUserPlainWordSpelling` で行い、ここは大きすぎる入力だけを門前で落とす。 */
const MAX_USER_PLAIN_WORD_INPUT_LENGTH = 64

export const userPlainWordContract = {
  /**
   * 語を登録し、新しく登録したか登録済みだったかを返す。
   * 断るのは、登録できる語でないとき、登録できる語の数が上限に達したとき、保存先に書けないとき。
   */
  register: commandBase
    .input(z.object({ word: z.string().min(1).max(MAX_USER_PLAIN_WORD_INPUT_LENGTH) }))
    .output(z.object({ outcome: z.enum(["registered", "duplicate"]) })),
}
