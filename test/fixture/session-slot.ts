import { isSessionSlot, type SessionSlot } from "../../src/shared/session/session-slot.ts"

/** セッションの番号として通る数を検査済みの型にする。通らない数を渡したテストの書き間違いは throw で落とす。 */
export function checkedSessionSlot(value: number): SessionSlot {
  if (!isSessionSlot(value)) {
    throw new Error(`セッションの番号として通らない: ${String(value)}`)
  }
  return value
}
