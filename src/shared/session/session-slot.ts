// レジストリの中のセッションの番号の型。

import { z } from "zod"

/** レジストリの中のセッションの番号（正の整数）。claude のセッションの ID とは別。 */
export type SessionSlot = number & { readonly __brand: "SessionSlot" }

export function isSessionSlot(value: unknown): value is SessionSlot {
  return typeof value === "number" && Number.isInteger(value) && value >= 1
}

export const sessionSlotSchema = z.custom<SessionSlot>(isSessionSlot)
