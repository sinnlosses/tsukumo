// ピンの行の、会話の記録（transcript）が消えるまでの残り日数。

import type { SessionPin } from "../../../shared/session/session-choice.ts"

type SessionPinExpiry = {
  readonly near: boolean
  readonly shortLabel: string
  readonly label: string
  readonly title: string
}

const DAY_MS = 86_400_000
const NEAR_DAYS = 7
const EXPIRING_LABEL = "まもなく消える"
const CAUSE = "（Claude Code が transcript を消す）"

export function sessionPinExpiry(pin: SessionPin, at: number): SessionPinExpiry {
  const days = Math.ceil((pin.expiresAt - at) / DAY_MS)
  const remaining = `あと ${String(days)} 日`
  const label = days <= 0 ? EXPIRING_LABEL : `${remaining}で消える`
  return {
    near: days <= NEAR_DAYS,
    shortLabel: days <= 0 ? EXPIRING_LABEL : remaining,
    label,
    title: `${label}${CAUSE}`,
  }
}
