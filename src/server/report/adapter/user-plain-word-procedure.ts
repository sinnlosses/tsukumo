// 「読みにくい語」の手続き。形は `userPlainWordContract`（読む）と `userPlainWordCommandContract`（登録する・外す）。
// 登録できる語かをここで判定し、保存の口の結果を応答か断りの定型文に訳す。届いた語はログにも断りの文にも写さない。

import { implement } from "@orpc/server"

import {
  userPlainWordCommandContract,
  userPlainWordContract,
} from "../../../shared/contract/user-plain-word.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import {
  isUserPlainWordSpelling,
  type UserPlainWordSpelling,
} from "../../../shared/report/user-plain-word-spelling.ts"
import { isoWithOffset } from "../../adapter/local-time.ts"
import type {
  UserPlainWordRemoveOutcome,
  UserPlainWordWriteOutcome,
} from "./user-plain-word-file.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。 */
export type UserPlainWordProcedurePorts = {
  readonly now: () => number
  /** 語と登録の日時（オフセット付きの ISO 8601）を保存先に足す。 */
  readonly register: (word: UserPlainWordSpelling, at: string) => UserPlainWordWriteOutcome
  /** 語の行を保存先からすべて除く。 */
  readonly unregister: (word: UserPlainWordSpelling) => UserPlainWordRemoveOutcome
  /** 保存先にある語。呼ぶたびに読み直す。 */
  readonly readUserPlainWords: () => readonly UserPlainWordSpelling[]
}

export type UserPlainWordCommandPorts = Pick<
  UserPlainWordProcedurePorts,
  "now" | "register" | "unregister"
>

export function userPlainWordProcedure(
  ports: Pick<UserPlainWordProcedurePorts, "readUserPlainWords">,
) {
  const procedure = implement(userPlainWordContract)
  return procedure.router({
    list: procedure.list.handler(() => [...ports.readUserPlainWords()]),
  })
}

export function userPlainWordCommandProcedure(ports: UserPlainWordCommandPorts) {
  const procedure = implement(userPlainWordCommandContract)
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
    unregister: procedure.unregister.handler(({ input, errors }) => {
      if (!isUserPlainWordSpelling(input.word)) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.userPlainWordInvalid } })
      }
      const outcome = ports.unregister(input.word)
      switch (outcome) {
        case "unregistered":
        case "absent":
          return { outcome }
        case "write-failed":
          throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.userPlainWordWriteFailed } })
        default:
          return outcome satisfies never
      }
    }),
  })
}
