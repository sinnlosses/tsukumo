import { describe, expect, it } from "vitest"

import {
  laneOfRun,
  laneStatusOf,
  laneTrailOf,
  type LaneWorkPlan,
  nextLaneWorkPlans,
} from "../../../src/shared/session/lane-work-plan.ts"
import type { Lane } from "../../../src/shared/session/lane.ts"
import { phaseDurationOf } from "../../../src/shared/session/phase-duration.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { currentWorkPlan } from "../../../src/shared/session/work-plan-fold.ts"
import {
  type LatestWorkPlan,
  parseWorkPlan,
  plannedPhasesOf,
} from "../../../src/shared/session/work-plan.ts"
import { LANE_PLAN, laneOf } from "../../fixture/lane.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { apply } from "../../fixture/session-state.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

const laneStarted = (lane: Lane): SessionEvent => ({ kind: "lane-started", lane, plan: LANE_PLAN })

const laneReturned = (lane: Lane, step: string): SessionEvent => ({
  kind: "lane-returned",
  lane,
  handback: { kind: "phase-done", position: { kind: "step", step }, summary: "架空のまとめ。" },
})

const progress = (run: string, phaseTitle: string): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: checkedTaskId(run),
    phases: [],
    agents: [{ index: 0, agentId: `agent-${run}`, state: "start", phaseTitle }],
  },
})

/** レーンの並びと同じ id を持つメインのワークプラン（レーンの写しがメインに通れば動いてしまう並び）。 */
const MAIN_PLAN: SessionEvent = { kind: "work-plan", ...LANE_PLAN, current: 1 }

const laneRecordsOf = (state: SessionState) =>
  state.records.flatMap((record) =>
    record.kind === "lane-work-plan" ? [`${record.lane.taskId}:${String(record.current)}`] : [],
  )

const mainCurrentOf = (state: SessionState) => {
  const plan = currentWorkPlan(state.records)
  return plan.kind === "planned" ? plan.current : undefined
}

describe("レーンのワークプラン（記録）", () => {
  it("2つの実行の写しと返却が交互に届いても、それぞれのレーンのワークプランだけが進む", () => {
    const state = apply(
      requestEvent(),
      laneStarted(LANE_A),
      laneStarted(LANE_B),
      progress("wf-a", "accept"),
      laneReturned(LANE_B, "impl-1"),
      progress("wf-b", "ship"),
      laneReturned(LANE_A, "accept"),
    )

    expect(laneRecordsOf(state)).toEqual(["T-a:1", "T-b:1", "T-a:2", "T-b:2", "T-b:3", "T-a:3"])
  })

  it("レーンの実行の写しは、同じ id のフェーズを持つメインのワークプランを動かさない", () => {
    const laned = apply(requestEvent(), MAIN_PLAN, laneStarted(LANE_A), progress("wf-a", "accept"))
    const unlaned = apply(requestEvent(), MAIN_PLAN, progress("wf-a", "accept"))

    expect(mainCurrentOf(laned)).toBe(1)
    expect(laneRecordsOf(laned)).toEqual(["T-a:1", "T-a:2"])
    expect(mainCurrentOf(unlaned)).toBe(2)
  })

  it("isolated の起動が無ければ、レーンの記録は増えず、写しと返却はメインのワークプランを進める", () => {
    const state = apply(requestEvent(), MAIN_PLAN, progress("wf-a", "accept"), {
      kind: "delegate-returned",
      handback: {
        kind: "phase-done",
        position: { kind: "step", step: "accept" },
        summary: "架空のまとめ。",
      },
    })

    expect(state.records.map((record) => record.kind)).toEqual([
      "request",
      "work-plan",
      "work-plan",
      "work-plan",
    ])
  })

  it("依頼でレーンを忘れ、前の依頼のレーンの返却では記録を足さない", () => {
    const state = apply(
      requestEvent(),
      laneStarted(LANE_A),
      requestEvent(),
      laneReturned(LANE_A, "impl-1"),
    )

    expect(laneRecordsOf(state)).toEqual(["T-a:1"])
  })
})

describe("laneTrailOf", () => {
  it("範囲の頭のフェーズは、レーンの最初の記録から測り、メインとほかのレーンの記録を混ぜない", () => {
    const timed: readonly (readonly [SessionEvent, number])[] = [
      [requestEvent(), 0],
      [MAIN_PLAN, 500],
      [laneStarted(LANE_A), 1_000],
      [laneStarted(LANE_B), 2_000],
      [laneReturned(LANE_B, "impl-1"), 5_000],
      [laneReturned(LANE_A, "impl-1"), 61_000],
      [{ ...MAIN_PLAN, current: 2 }, 70_000],
    ]
    const state = timed.reduce(
      (current, [event, at]) => applySessionEvent(current, event, at),
      INITIAL_SESSION_STATE,
    )
    const closedAt = { kind: "stamped", at: 91_000 } as const
    const durationsOf = (lane: Lane) => {
      const trail = laneTrailOf(state.records, lane.taskId)
      const durationOf = phaseDurationOf(trail, closedAt)
      const last = trail.plans.at(-1)
      return last === undefined
        ? []
        : plannedPhasesOf(last).map((phase) => [phase.name, durationOf(phase.key)])
    }

    expect(durationsOf(LANE_A)).toEqual([
      ["架空の計画", { kind: "unknown" }],
      ["架空の実装", { kind: "known", milliseconds: 60_000 }],
      ["架空の受け入れ", { kind: "known", milliseconds: 30_000 }],
      ["架空の送り出し", { kind: "unknown" }],
    ])
    expect(durationsOf(LANE_B)[1]).toEqual(["架空の実装", { kind: "known", milliseconds: 3_000 }])
  })
})

describe("laneStatusOf", () => {
  const lanePlanAt = (steps: readonly string[]): LaneWorkPlan => {
    const lanes = steps.reduce(
      (current, step) =>
        nextLaneWorkPlans(current, {
          kind: "lane-returned",
          lane: LANE_A,
          handback: {
            kind: "phase-done",
            position: { kind: "step", step },
            summary: "架空のまとめ。",
          },
        }),
      nextLaneWorkPlans([], { kind: "lane-started", lane: LANE_A, plan: LANE_PLAN }),
    )
    const [entry] = lanes
    if (entry === undefined) {
      throw new Error("レーンが無い")
    }
    return entry
  }
  const groupMain = (finishedInGroup: readonly string[]): LatestWorkPlan => {
    const plan = parseWorkPlan({
      phases: [
        [
          { id: "T-a", name: "架空のタスクA" },
          { id: "T-b", name: "架空のタスクB" },
        ],
      ],
      current: 0,
      finishedInGroup,
    })
    return plan === undefined ? { kind: "none" } : { kind: "planned", ...plan }
  }

  it("実行の終わりの通知が未着なら running", () => {
    expect(laneStatusOf(lanePlanAt([]), false, groupMain([]))).toBe("running")
  })

  it("終わっていて送り出しにいて、メインの並列のフェーズが未完なら awaiting-merge", () => {
    expect(laneStatusOf(lanePlanAt(["plan", "impl-1", "accept"]), true, groupMain([]))).toBe(
      "awaiting-merge",
    )
  })

  it("同じ位置でメインの並列のフェーズが finishedInGroup に入っていれば merged", () => {
    expect(
      laneStatusOf(lanePlanAt(["plan", "impl-1", "accept"]), true, groupMain(["架空のタスクA"])),
    ).toBe("merged")
  })

  it("メインの並列のフェーズが report で閉じて済んでいれば merged", () => {
    const closed = parseWorkPlan({
      phases: [
        [
          { id: "T-a", name: "架空のタスクA" },
          { id: "T-b", name: "架空のタスクB" },
        ],
      ],
      current: 1,
    })
    expect(closed).toBeDefined()
    expect(
      laneStatusOf(
        lanePlanAt(["plan", "impl-1", "accept"]),
        true,
        closed === undefined ? { kind: "none" } : { kind: "planned", ...closed },
      ),
    ).toBe("merged")
  })

  it("終わっていて送り出しの手前なら stopped", () => {
    expect(laneStatusOf(lanePlanAt(["plan"]), true, groupMain([]))).toBe("stopped")
  })
})

describe("nextLaneWorkPlans・laneOfRun", () => {
  const started = [LANE_A, LANE_B].reduce(
    (lanes, lane) => nextLaneWorkPlans(lanes, { kind: "lane-started", lane, plan: LANE_PLAN }),
    nextLaneWorkPlans([], { kind: "request", text: "架空の依頼", images: [], documents: [] }),
  )

  it("同じタスクの開始は、開始の順の位置のまま新しい実行に置き換える", () => {
    const restarted = laneOf("T-a", "wf-a2")

    expect(
      nextLaneWorkPlans(started, { kind: "lane-started", lane: restarted, plan: LANE_PLAN }).map(
        (entry) => entry.lane,
      ),
    ).toEqual([restarted, LANE_B])
  })

  it("実行の ID からレーンを引き、レーンでない実行は undefined", () => {
    expect(laneOfRun(started, checkedTaskId("wf-b"))?.lane).toEqual(LANE_B)
    expect(laneOfRun(started, checkedTaskId("wf-main"))).toBeUndefined()
  })
})
