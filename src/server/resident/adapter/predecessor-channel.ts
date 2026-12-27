// 後継のサーバの側から、自分を起動した前のサーバと話す口。
// 待ち受けたと伝えるまでのどの失敗も投げるので、呼び出し側は何も公開しないままプロセスを終えられる。

import type { Server } from "node:net"
import process from "node:process"
import { setTimeout as delay } from "node:timers/promises"

import {
  createPredecessorInbox,
  type SuccessorMessage,
  TAKEOVER_TIMEOUT_MS,
} from "../core/handover-message.ts"

export type PredecessorChannel = {
  /** 準備を終えたと伝え、起動トークンを受け取る。受け取ったあとは、前のサーバがセッションレジストリを書かない。 */
  readonly adoptToken: () => Promise<string>
  /** 待ち受けの直前まで組んだと伝え、待ち受けのハンドルを受け取る。解けたその場で待ち受けないと、届いた接続が答えの無いまま止まる。 */
  readonly takeListener: () => Promise<Server>
  /** 待ち受けたと伝える。以後、前のサーバの終わりを失敗と読まない。 */
  readonly reportListening: () => void
  /** 理由は定型文だけを渡す。 */
  readonly reportFailure: (reason: string) => Promise<void>
  /** 前のサーバが終わるのを待つ。上限を過ぎたら待たずに進む。 */
  readonly predecessorEnd: () => Promise<void>
}

/** 前のサーバに起動されていなければ undefined。 */
export function openPredecessorChannel(): PredecessorChannel | undefined {
  if (process.send === undefined) {
    return undefined
  }
  const inbox = createPredecessorInbox<Server>()
  const ended = Promise.withResolvers<void>()
  process.on("message", (message, handle) => {
    inbox.deliver(message, handle !== undefined && "listening" in handle ? handle : undefined)
  })
  process.once("disconnect", () => {
    inbox.close("前のサーバが途中で終わった")
    ended.resolve()
  })
  const send = (message: SuccessorMessage): Promise<void> =>
    new Promise((resolve) => {
      process.send?.(message, undefined, undefined, (error) => {
        if (error !== null) {
          inbox.close(error.message)
        }
        resolve()
      })
    })
  return {
    adoptToken: async () => {
      void send({ kind: "prepared" })
      const { message } = await inbox.next("adopt", AbortSignal.timeout(TAKEOVER_TIMEOUT_MS))
      return message.token
    },
    takeListener: async () => {
      void send({ kind: "accepting" })
      const { handle } = await inbox.next("listener", AbortSignal.timeout(TAKEOVER_TIMEOUT_MS))
      if (handle === undefined) {
        throw new Error("待ち受けのハンドルが届かなかった")
      }
      return handle
    },
    reportListening: () => {
      if (!process.connected) {
        throw new Error("前のサーバが途中で終わった")
      }
      void send({ kind: "listening" })
    },
    reportFailure: (reason) => send({ kind: "failed", reason }),
    predecessorEnd: () => Promise.race([ended.promise, delay(TAKEOVER_TIMEOUT_MS)]),
  }
}
