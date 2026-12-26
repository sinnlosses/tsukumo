import { describe, expect, it } from "vitest"

import type { BackgroundTask } from "../../../src/shared/session-driver/background-task.ts"
import type { Lane } from "../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { sessionOverviewOf } from "../../../src/shared/session/session-overview.ts"
import {
  laneOf,
  laneReturnedEvent,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../fixture/lane.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { stateAfter } from "../../fixture/work-strip-event.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")
const LANE_C = laneOf("T-c", "wf-c")

const running = (...lanes: readonly Lane[]): SessionEvent => ({
  kind: "background-tasks-changed",
  tasks: lanes.map(({ run }): BackgroundTask => ({
    taskId: run,
    kind: "workflow",
    description: "架空の流れ",
  })),
})

const copied = (lane: Lane): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: [{ index: 0, agentId: `agent-${lane.run}`, state: "progress", phaseTitle: "impl-1" }],
  },
})

const said = (lane: Lane, text: string): SessionEvent => ({
  kind: "lane-speech",
  lane,
  text,
  expression: "default",
})

/** メインのワークプランで T-a を済みにする（送り出し済み）。 */
const MERGED_A = {
  ...MAIN_PARALLEL_PLAN_EVENT,
  finishedInGroup: ["架空の実装A"],
} satisfies SessionEvent

const START: readonly SessionEvent[] = [
  requestEvent("架空の依頼"),
  MAIN_PARALLEL_PLAN_EVENT,
  running(LANE_A, LANE_B),
  laneStartedEvent(LANE_A),
  laneStartedEvent(LANE_B),
  copied(LANE_A),
  copied(LANE_B),
]

function lanesAfter(events: readonly SessionEvent[]) {
  return sessionOverviewOf(
    { slot: checkedSessionSlot(1), cwd: "/架空の作業ツリー", state: stateAfter(events) },
    60_000,
  ).lanes
}

/** 実装と受け入れを返して、送り出しのフェーズまで進める。 */
const returnedToShip = (lane: Lane): readonly SessionEvent[] => [
  laneReturnedEvent(lane, "impl-1", ""),
  laneReturnedEvent(lane, "accept", ""),
]

describe("概況のレーン", () => {
  it("走っているレーンを席の順に、タスクの ID・題・位置・最新の一言つきで持つ", () => {
    const lanes = lanesAfter([...START, said(LANE_A, "一言目"), said(LANE_A, "二言目")])

    expect(lanes).toEqual([
      {
        taskId: "T-a",
        title: "架空の実装A",
        seat: 1,
        position: "2/4",
        speech: "二言目",
      },
      { taskId: "T-b", title: "架空の実装B", seat: 2, position: "2/4" },
    ])
  })

  it("マージを待つレーンは残り、マージが済むと消える", () => {
    const awaiting = [...START, ...returnedToShip(LANE_A), running(LANE_B)]

    expect(lanesAfter(awaiting).map(({ taskId }) => taskId)).toEqual(["T-a", "T-b"])
    expect(lanesAfter([...awaiting, MERGED_A]).map(({ taskId }) => taskId)).toEqual(["T-b"])
  })

  it("送り出しの手前で止まったレーンは消える", () => {
    expect(lanesAfter([...START, running(LANE_B)]).map(({ taskId }) => taskId)).toEqual(["T-b"])
  })

  it("済んだレーンの席は次のレーンが引き継ぎ、ほかのレーンの席は変わらない", () => {
    const lanes = lanesAfter([
      ...START,
      ...returnedToShip(LANE_A),
      running(LANE_B),
      MERGED_A,
      running(LANE_B, LANE_C),
      laneStartedEvent(LANE_C),
    ])

    expect(lanes.map(({ taskId, seat }) => [taskId, seat])).toEqual([
      ["T-c", 1],
      ["T-b", 2],
    ])
  })

  it("止まって決着したレーンの走り直しは、前の番号でなく空いている最小の番号に座る", () => {
    const restarted = laneOf("T-b", "wf-b2")
    const lanes = lanesAfter([...START, running(), running(restarted), laneStartedEvent(restarted)])

    expect(lanes.map(({ taskId, seat }) => [taskId, seat])).toEqual([["T-b", 1]])
  })

  it("次の依頼へ持ち越した走っているレーンは、席を保って残る", () => {
    const lanes = lanesAfter([...START, requestEvent("架空の次の依頼")])

    expect(lanes.map(({ taskId, title, seat }) => [taskId, title, seat])).toEqual([
      ["T-a", "架空の実装A", 1],
      ["T-b", "架空の実装B", 2],
    ])
  })

  it("セッションが終わると消える", () => {
    expect(lanesAfter([...START, { kind: "session-ended", reason: "架空の終了" }])).toEqual([])
  })
})
