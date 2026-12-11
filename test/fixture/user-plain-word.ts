import type { UserPlainWordCommandPorts } from "../../src/server/report/adapter/user-plain-word-procedure.ts"
import {
  isUserPlainWordSpelling,
  type UserPlainWordSpelling,
} from "../../src/shared/report/user-plain-word-spelling.ts"

/** 登録できる語として通る文字列を検査済みの型にする。通らない文字列を渡したテストの書き間違いは throw で落とす。 */
export function checkedUserPlainWord(value: string): UserPlainWordSpelling {
  if (!isUserPlainWordSpelling(value)) {
    throw new Error(`登録できる語として通らない: ${value}`)
  }
  return value
}

/** コマンドのルータを組むテストのうち、読みにくい語の登録と外すを使わないものが渡す口。呼ばれたら書けないと答える。 */
export const UNUSED_USER_PLAIN_WORD_PORTS = {
  now: () => 0,
  register: () => "write-failed",
  unregister: () => "write-failed",
} satisfies UserPlainWordCommandPorts
