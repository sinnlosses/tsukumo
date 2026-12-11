// 利用者が登録した「読みにくい語」の保存の1行の形と、読んだ行から照合に使う綴りの一覧を作る規則、登録の判定。

import { unique } from "remeda"
import { z } from "zod"

import {
  isUserPlainWordSpelling,
  USER_PLAIN_WORD_CAPACITY,
  type UserPlainWordSpelling,
} from "../../../../shared/report/user-plain-word-spelling.ts"

/** 保存の1行。持つのは語と登録の日時だけ。 */
export const userPlainWordLineSchema = z.object({ word: z.string(), at: z.string() })

type UserPlainWordLine = z.infer<typeof userPlainWordLineSchema>

/** 登録の判定。`registered` だけが保存の行を1つ足す。 */
export type UserPlainWordRegistration = "registered" | "duplicate" | "limit"

/** 外した結果。`unregistered` だけが保存の行を減らす。 */
export type UserPlainWordRemoval = "unregistered" | "absent"

/** 検査を通らない語は飛ばし、同じ語は最初の1件だけ残す。上限では切らない。 */
export function userPlainWordsOf(
  lines: readonly UserPlainWordLine[],
): readonly UserPlainWordSpelling[] {
  return unique(lines.map(({ word }) => word).filter(isUserPlainWordSpelling))
}

/** 保存済みの語に `word` を足せるか。重複を上限より先に見るので、上限に達していても登録済みの語は `duplicate`。 */
export function registrationOf(
  existing: readonly UserPlainWordSpelling[],
  word: UserPlainWordSpelling,
): UserPlainWordRegistration {
  if (existing.includes(word)) {
    return "duplicate"
  }
  return existing.length >= USER_PLAIN_WORD_CAPACITY ? "limit" : "registered"
}
