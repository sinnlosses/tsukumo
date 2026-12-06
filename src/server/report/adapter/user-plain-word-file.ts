// 利用者が登録した「読みにくい語」の保存のファイル。1行に語と登録の日時を持ち、追記だけで、削除は行を消す。
// 同時の登録で上限を数件超える・同じ語が2行になることは許す（読む側が重複を畳む）。

import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"
import { appendJsonLine, readValidLines } from "../../adapter/lib/jsonl.ts"
import {
  registrationOf,
  type UserPlainWordRegistration,
  userPlainWordLineSchema,
  userPlainWordsOf,
} from "../core/rules/user-plain-word.ts"

/** 登録の結果。`write-failed` は保存先に書けなかったとき。 */
export type UserPlainWordWriteOutcome = UserPlainWordRegistration | "write-failed"

/** 呼ぶたびに読む。別のプロセスが登録した語も次の検査から効く。無い・読めないファイルは空。 */
export function readUserPlainWords(path: string): readonly UserPlainWordSpelling[] {
  return userPlainWordsOf(readValidLines(path, userPlainWordLineSchema))
}

/** 足せる語なら、語と登録の日時だけの1行を追記する。 */
export function registerUserPlainWord(
  path: string,
  word: UserPlainWordSpelling,
  at: string,
): UserPlainWordWriteOutcome {
  const registration = registrationOf(readUserPlainWords(path), word)
  if (registration !== "registered") {
    return registration
  }
  return appendJsonLine(path, { word, at }) ? "registered" : "write-failed"
}
