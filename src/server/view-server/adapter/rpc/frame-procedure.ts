// 押し出し（セッション1件のフレームと、全セッションの概況）の購読と、生存確認の手続き。形は `frameContract`。
//
// 購読の元はコールバックのままで、ここはそれを Event Iterator へ写すだけ。
// `hello`・`all` を先に送る順序を決めているのは購読の元の側で、ここは届いた順に流す。

import { implement } from "@orpc/server"

import { frameContract } from "../../../../shared/contract/frame.ts"
import { FRAME_ERROR_REASON } from "../../../../shared/frame-error-reason.ts"
import type { ServerFrame } from "../../../../shared/frame.ts"
import type { SessionOverviewChange } from "../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../shared/session/session-slot.ts"

/**
 * 接続を購読に加える口。呼んだ瞬間に最初の1つを同期で `send` へ渡し、以後の値を配る。
 * 外すための関数を返す。
 */
type Subscribe<Value> = (send: (value: Value) => void) => () => void

export type FrameProcedurePorts = {
  /** 番号の指す1件の購読の口。番号が欠けていれば並びの先頭の件のもの。指す件が無ければ undefined。 */
  readonly subscriptionOf: (slot?: SessionSlot) => Subscribe<ServerFrame> | undefined
  readonly subscribeOverviews: Subscribe<SessionOverviewChange>
}

export function frameProcedure(ports: FrameProcedurePorts) {
  const procedure = implement(frameContract)
  return procedure.router({
    subscribe: procedure.subscribe.handler(({ input, errors, signal }) => {
      const subscribe = ports.subscriptionOf(input?.slot)
      if (subscribe === undefined) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.sessionSlotVacant } })
      }
      return pushedValuesOf(subscribe, signal)
    }),
    overviews: procedure.overviews.handler(({ signal }) =>
      pushedValuesOf(ports.subscribeOverviews, signal),
    ),
    ping: procedure.ping.handler(() => {}),
  })
}

/**
 * コールバックの購読を async generator へ写す。
 *
 * - 取りこぼさず、捨てない: 読み手が次を取りに来るまでの値は全部溜める（oRPC の `EventPublisher` は既定で100件を超えると古いものから捨て、畳み込みが食い違う）
 * - 手続きの `signal` で購読を外す: 接続が切れると oRPC は `signal` を中断するだけで、次の値が届くまで generator の `finally` は走らない。
 *   値を待っている間も中断で起こす
 */
async function* pushedValuesOf<Value extends object>(
  subscribe: Subscribe<Value>,
  signal?: AbortSignal,
): AsyncGenerator<Value> {
  const buffered: Value[] = []
  // 次の値（か中断）を待っている読み手を起こす関数。待っていない間は空。
  let wake: (() => void) | undefined = undefined
  const unsubscribe = subscribe((value) => {
    buffered.push(value)
    wake?.()
  })
  const onAbort = (): void => {
    wake?.()
  }
  signal?.addEventListener("abort", onAbort)
  try {
    for (;;) {
      if (signal?.aborted === true) {
        return
      }
      const next = buffered.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      await new Promise<void>((resolve) => {
        wake = resolve
      })
      wake = undefined
    }
  } finally {
    signal?.removeEventListener("abort", onAbort)
    unsubscribe()
  }
}
