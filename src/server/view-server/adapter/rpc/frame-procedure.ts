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
import { pushedValuesOf, type Subscribe } from "../../../adapter/pushed-value.ts"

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
