// 保存したセッションレジストリから戻す途中か、戻せなかった件の行。会話の内容は持たない。

import { isPlainObject } from "remeda"
import { z } from "zod"

import { isSessionSlot, type SessionSlot } from "./session-slot.ts"

export type RestorationFailure = "cwd-missing" | "occupied" | "record-missing" | "launch-failed"

export type SessionRestoration = {
  readonly slot: SessionSlot
  readonly cwd: string
  readonly state:
    | { readonly kind: "restoring" }
    | { readonly kind: "failed"; readonly reason: RestorationFailure }
}

export const sessionRestorationSchema = z.custom<SessionRestoration>(
  (value) => isPlainObject(value) && isSessionSlot(value["slot"]),
)

/** 番号の件が戻す途中か。戻し終えるか戻せないと決まれば false。 */
export function isRestoring(
  restorations: readonly SessionRestoration[],
  slot: SessionSlot,
): boolean {
  return restorations.some(
    (restoration) => restoration.slot === slot && restoration.state.kind === "restoring",
  )
}
