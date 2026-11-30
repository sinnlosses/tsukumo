import { describe, expect, it } from "vitest"

import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { waitingLineDueAt } from "../../../src/shared/session/shown-reaction.ts"
import { characterChangedEvent } from "../../fixture/character.ts"
import { requestEvent } from "../../fixture/session-event.ts"

const FINISHED_AT = 4

function closedTurnState(waitingLine: "1m" | "2m" | "off"): SessionState {
  const events: readonly SessionEvent[] = [
    characterChangedEvent(),
    {
      kind: "speaking-pace-changed",
      speakingPace: { waitingLine, progressNudge: "5m" },
      scope: "launch",
    },
    requestEvent(),
    { kind: "speech", text: "架空のセリフ", expression: "proud" },
    { kind: "turn-finished", outcome: { kind: "completed" } },
  ]
  return events.reduce(
    (state, event, index) => applySessionEvent(state, event, index),
    INITIAL_SESSION_STATE,
  )
}

describe("waitingLineDueAt の間", () => {
  it.each([
    ["1m", FINISHED_AT + 60_000],
    ["2m", FINISHED_AT + 120_000],
    ["off", undefined],
  ] as const)("間が %s なら、ターンが閉じたあとの時刻は %s", (waitingLine, expected) => {
    expect(waitingLineDueAt(closedTurnState(waitingLine))).toBe(expected)
  })
})
