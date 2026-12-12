import { describe, expect, it } from "vitest"

import type { BackgroundTask } from "../../../src/shared/session-driver/background-task.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { waitingLineDueAt } from "../../../src/shared/session/shown-reaction.ts"
import { characterChangedEvent } from "../../fixture/character.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"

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

  it("ターンが閉じたあとも委譲先が動いていれば、委譲先が空になった時刻から間を数える", () => {
    const startedAt = 2
    const emptiedAt = 300_000
    const backgroundTask = {
      taskId: checkedTaskId("wf-1"),
      kind: "workflow",
      description: "架空の流れ",
    } satisfies BackgroundTask
    const timed: readonly (readonly [SessionEvent, number])[] = [
      [characterChangedEvent(), 0],
      [
        {
          kind: "speaking-pace-changed",
          speakingPace: { waitingLine: "2m", progressNudge: "5m" },
          scope: "launch",
        },
        0,
      ],
      [requestEvent(), 1],
      [{ kind: "background-tasks-changed", tasks: [backgroundTask] }, startedAt],
      [{ kind: "turn-finished", outcome: { kind: "completed" } }, FINISHED_AT],
      [{ kind: "background-tasks-changed", tasks: [] }, emptiedAt],
    ]
    const state = timed.reduce(
      (current, [event, at]) => applySessionEvent(current, event, at),
      INITIAL_SESSION_STATE,
    )

    expect(waitingLineDueAt(state)).toBe(emptiedAt + 120_000)
  })
})
