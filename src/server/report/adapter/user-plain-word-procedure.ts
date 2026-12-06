// 「読みにくい語」の登録のコマンドの手続き。形は `userPlainWordContract`。
// 登録できる語かをここで判定し、保存の口の結果を応答か断りの定型文に訳す。届いた語はログにも断りの文にも写さない。

import { implement } from "@orpc/server"

import { userPlainWordContract } from "../../../shared/contract/user-plain-word.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import {
  isUserPlainWordSpelling,
  type UserPlainWordSpelling,
} from "../../../shared/report/user-plain-word-spelling.ts"
import { isoWithOffset } from "../../adapter/local-time.ts"
import type { UserPlainWordWriteOutcome } from "./user-plain-word-file.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。 */
export type UserPlainWordProcedurePorts = {
  readonly now: () => number
  /** 語と登録の日時（オフセット付きの ISO 8601）を保存先に足す。 */
  readonly register: (word: UserPlainWordSpelling, at: string) => UserPlainWordWriteOutcome
}

export function userPlainWordProcedure(ports: UserPlainWordProcedurePorts) {
  const procedure = implement(userPlainWordContract)
  return procedure.router({
    register: procedure.register.handler(({ input, errors }) => {
      if (!isUserPlainWordSpelling(input.word)) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.userPlainWordInvalid } })
      }
      const outcome = ports.register(input.word, isoWithOffset(ports.now()))
      switch (outcome) {
        case "registered":
        case "duplicate":
          return { outcome }
        case "limit":
          throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.userPlainWordLimit } })
        case "write-failed":
          throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.userPlainWordWriteFailed } })
        default:
          return outcome satisfies never
      }
    }),
  })
}
