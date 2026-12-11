// 利用者が登録した「読みにくい語」の保存のファイル。1行に語と登録の日時を持つ。登録は追記し、外すときはその語の行を除いて丸ごと書き直す。
// 同時の登録で上限を数件超える・同じ語が2行になることは許す（読む側が重複を畳む）。
// 外すときの読みと書き直しのあいだに別のプロセスが追記した行は失われうる。

import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { appendJsonLine, readValidLines } from "../../adapter/lib/jsonl.ts"
import {
  registrationOf,
  type UserPlainWordRegistration,
  type UserPlainWordRemoval,
  userPlainWordLineSchema,
  userPlainWordsOf,
} from "../core/rules/user-plain-word.ts"

/** 登録の結果。`write-failed` は保存先に書けなかったとき。 */
export type UserPlainWordWriteOutcome = UserPlainWordRegistration | "write-failed"

/** 外した結果。`write-failed` は保存先に書けなかったとき。 */
export type UserPlainWordRemoveOutcome = UserPlainWordRemoval | "write-failed"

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

/** 語の行を重複の行も含めてすべて除いて書き直す。語の行が無ければ書かない。壊れた行は書き直しで落ちる。 */
export function unregisterUserPlainWord(
  path: string,
  word: UserPlainWordSpelling,
): UserPlainWordRemoveOutcome {
  const lines = readValidLines(path, userPlainWordLineSchema)
  const kept = lines.filter((line) => line.word !== word)
  if (kept.length === lines.length) {
    return "absent"
  }
  try {
    writeFileAtomic(path, kept.map((line) => `${JSON.stringify(line)}\n`).join(""))
    return "unregistered"
  } catch {
    // 書けなかったことは戻り値で手続きへ返し、断りの定型文にする
    return "write-failed"
  }
}
