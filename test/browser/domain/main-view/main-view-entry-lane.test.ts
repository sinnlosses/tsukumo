// レーンの `lane-work-plan` の記録が、レーンの印つきの中間レポート（`phase-shift`）になること。
import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../../src/browser/domain/main-view/main-view-entry.ts"
import type { MainViewEntry } from "../../../../src/browser/domain/main-view/main-view-shape.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import {
  laneOf,
  laneReturnedEvent,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../../fixture/lane.ts"
import { requestEvent } from "../../../fixture/session-event.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

const MAIN_PLAN = MAIN_PARALLEL_PLAN_EVENT
const laneStarted = laneStartedEvent
const laneReturned = laneReturnedEvent

const fold = (events: readonly (readonly [SessionEvent, number])[]) =>
  events.reduce((state, [event, at]) => applySessionEvent(state, event, at), INITIAL_SESSION_STATE)

const shiftsOf = (entries: readonly MainViewEntry[]) =>
  entries.flatMap((entry) => (entry.kind === "phase-shift" ? [entry] : []))

const interleaved = [
  [requestEvent(), 0],
  [MAIN_PLAN, 1000],
  [laneStarted(LANE_A), 2000],
  [laneStarted(LANE_B), 3000],
  [laneReturned(LANE_A, "impl-1", "Aを実装した。"), 6000],
  [laneReturned(LANE_B, "impl-1", "Bを実装した。"), 9000],
  [laneReturned(LANE_A, "accept", "Aの続きを実装した。"), 12000],
] as const

describe("レーンの中間レポート", () => {
  it("2本のレーンの返却が交互に届くと、記録の順にタスク ID・縁の線・そのレーンの所要がつく", () => {
    const shifts = shiftsOf(mainViewEntries(fold(interleaved)))

    expect(shifts.map((shift) => shift.lane)).toEqual([
      { taskId: "T-a", edge: "solid" },
      { taskId: "T-b", edge: "dotted" },
      { taskId: "T-a", edge: "solid" },
    ])
    expect(shifts.map((shift) => shift.duration)).toEqual([
      { kind: "known", milliseconds: 4000 },
      { kind: "known", milliseconds: 6000 },
      { kind: "known", milliseconds: 6000 },
    ])
  })

  it("まとめの空の返却とレーンの開始の記録は出さない", () => {
    const shifts = shiftsOf(
      mainViewEntries(
        fold([
          [requestEvent(), 0],
          [MAIN_PLAN, 1000],
          [laneStarted(LANE_A), 2000],
          [laneReturned(LANE_A, "impl-1", ""), 6000],
        ]),
      ),
    )

    expect(shifts).toEqual([])
  })

  it("同じ記録の並びで2回導くと、同じ参照の要素を返す", () => {
    const state = fold(interleaved)

    const first = shiftsOf(mainViewEntries(state))
    const second = shiftsOf(mainViewEntries(state))

    expect(second.every((shift, index) => shift === first[index])).toBe(true)
  })
})
