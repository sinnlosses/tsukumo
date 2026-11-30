import { renderHook } from "@testing-library/react"
import { vi } from "vitest"

import { useCurrentStep } from "../../src/browser/components/page/conversation/components/main-view/hooks/use-current-step.ts"
import {
  useWorkStrip,
  type WorkStripModel,
} from "../../src/browser/components/page/conversation/components/main-view/hooks/use-work-strip.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { putSession } from "../browser/session-store.ts"
import { requestEvent } from "./session-event.ts"

export const START = 1_700_000_000_000

export const workRequest = requestEvent()
export const plan: Extract<SessionEvent, { readonly kind: "work-plan" }> = {
  kind: "work-plan",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
  phases: ["架空の段A", "架空の段B"],
  phaseIds: [],
  current: 0,
  finishedInGroup: [],
  phaseSummary: "",
}

/** Bash の許可のお伺いが 1 件届いた状態。 */
export function permissionPending(id: string): SessionEvent {
  return {
    kind: "pending-changed",
    pending: [{ kind: "permission", id, toolName: "Bash", input: { command: "架空のコマンド" } }],
  }
}

export function foldTimed(events: readonly (readonly [SessionEvent, number])[]): SessionState {
  return events.reduce(
    (state, [event, at]) => applySessionEvent(state, event, at),
    INITIAL_SESSION_STATE,
  )
}

/** 走っている手順の文（流れの末尾の行と狭い画面の「いまの段」が読む値）。ワークプランが無ければ undefined。 */
export function activityTextAt(state: SessionState, now: number): string | undefined {
  vi.spyOn(Temporal.Now, "instant").mockReturnValue(Temporal.Instant.fromEpochMilliseconds(now))
  putSession(state)
  const step = renderHook(() => useCurrentStep()).result.current
  return step.kind === "shown" ? step.activity.text : undefined
}

export function stripAt(state: SessionState, now: number): WorkStripModel {
  vi.spyOn(Temporal.Now, "instant").mockReturnValue(Temporal.Instant.fromEpochMilliseconds(now))
  putSession(state)
  return renderHook(() => useWorkStrip()).result.current
}
