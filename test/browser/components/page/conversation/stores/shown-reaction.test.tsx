import { act, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useShownReaction } from "../../../../../../src/browser/components/page/conversation/stores/shown-reaction.ts"
import { NO_WELCOME_HEAD } from "../../../../../../src/shared/recommendation/welcome-greeting.ts"
import type { SessionEvent } from "../../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../src/shared/session/session-state.ts"
import { waitingLineDueAt } from "../../../../../../src/shared/session/shown-reaction.ts"
import { characterChangedEvent } from "../../../../../fixture/character.ts"
import { reportEvent } from "../../../../../fixture/report-event.ts"
import { requestEvent } from "../../../../../fixture/session-event.ts"
import { advanceState, putSession } from "../../../../session-store.ts"

/** 依頼に答えてターンが閉じ、待ちの一言の期日を待っている姿。 */
function waitingState(): SessionState {
  const events: readonly SessionEvent[] = [
    characterChangedEvent(),
    requestEvent(),
    reportEvent({
      waitingLine: { kind: "speech", text: "架空の待ちの一言", expression: "curious" },
    }),
    { kind: "turn-finished", outcome: { kind: "completed" } },
  ]
  return events.reduce(
    (state, event, index) => applySessionEvent(state, event, index),
    INITIAL_SESSION_STATE,
  )
}

function ShownProbe({ name, now }: { readonly name: string; readonly now: number }) {
  const reaction = useShownReaction(NO_WELCOME_HEAD, now)
  return <span data-testid={name}>{reaction.kind}</span>
}

describe("useShownReaction", () => {
  it("2つの部品の時刻が待ちの一言の期日をまたいでいるときに姿が進んでも、それぞれの反応を出し続ける", () => {
    const state = waitingState()
    const dueAt = waitingLineDueAt(state) ?? 0
    putSession(state)
    render(
      <>
        <ShownProbe name="before" now={dueAt - 1} />
        <ShownProbe name="after" now={dueAt} />
      </>,
    )

    act(() => {
      advanceState({ ...state })
    })

    expect([
      screen.getByTestId("before").textContent,
      screen.getByTestId("after").textContent,
    ]).toEqual(["none", "shown"])
  })
})
