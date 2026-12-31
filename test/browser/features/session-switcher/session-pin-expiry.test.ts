import { describe, expect, it } from "vitest"

import { sessionPinExpiry } from "../../../../src/browser/features/session-switcher/session-pin-expiry.ts"

const AT = Temporal.Instant.from("2026-01-15T01:00:00Z").epochMilliseconds
const DAY = 86_400_000

describe("sessionPinExpiry", () => {
  it.each([
    [8, { near: false, shortLabel: "あと 8 日", label: "あと 8 日で消える" }],
    [6.5, { near: true, shortLabel: "あと 7 日", label: "あと 7 日で消える" }],
    [0, { near: true, shortLabel: "まもなく消える", label: "まもなく消える" }],
    [-2, { near: true, shortLabel: "まもなく消える", label: "まもなく消える" }],
  ] as const)("残り %s 日は、端数を切り上げて数え、7日以下で近いとする", (daysLeft, expected) => {
    expect(sessionPinExpiry({ pinnedAt: AT, expiresAt: AT + daysLeft * DAY }, AT)).toStrictEqual({
      ...expected,
      title: `${expected.label}（Claude Code が transcript を消す）`,
    })
  })
})
