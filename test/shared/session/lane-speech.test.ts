import { describe, expect, it } from "vitest"

import type { Expression } from "../../../src/shared/character-pack/expression.ts"
import type { BackgroundTask } from "../../../src/shared/session-driver/background-task.ts"
import { currentLaneWorkPlans } from "../../../src/shared/session/lane-work-plan.ts"
import type { Lane } from "../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import type { WorkflowAgent } from "../../../src/shared/session/workflow-step.ts"
import { laneOf, laneStartedEvent, MAIN_PARALLEL_PLAN_EVENT } from "../../fixture/lane.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

const REQUEST: SessionEvent = { kind: "request", text: "架空の依頼", images: [], documents: [] }

const running = (...lanes: readonly Lane[]): SessionEvent => ({
  kind: "background-tasks-changed",
  tasks: lanes.map(({ run }): BackgroundTask => ({
    taskId: run,
    kind: "workflow",
    description: "架空の流れ",
  })),
})

const copied = (lane: Lane, overrides: Partial<WorkflowAgent> = {}): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: [
      {
        index: 0,
        agentId: `agent-${lane.run}`,
        state: "progress",
        phaseTitle: "impl-1",
        ...overrides,
      },
    ],
  },
})

const said = (lane: Lane, text: string, expression: Expression = "default"): SessionEvent => ({
  kind: "lane-speech",
  lane,
  text,
  expression,
})

/** 1件目を時刻 1、以降を 1 ずつ進めて畳む。 */
const applied = (
  events: readonly SessionEvent[],
  from: SessionState = INITIAL_SESSION_STATE,
): SessionState =>
  events.reduce((state, event, index) => applySessionEvent(state, event, index + 1), from)

/** 2つのレーンが走り、それぞれの写しが届いた状態。 */
const twoLanes = (): SessionState =>
  applied([
    REQUEST,
    MAIN_PARALLEL_PLAN_EVENT,
    running(LANE_A, LANE_B),
    laneStartedEvent(LANE_A),
    laneStartedEvent(LANE_B),
    copied(LANE_A),
    copied(LANE_B),
  ])

const speechOf = (state: SessionState, lane: Lane) =>
  state.workflowRuns.find((run) => run.taskId === lane.run)?.latestSpeech

describe("applySessionEvent（レーンの声）", () => {
  it("声はその実行の最新の1件に入り、同じレーンの次の声で置き換わり、別のレーンの声と混ざらない", () => {
    const state = applied(
      [said(LANE_A, "架空の声1"), said(LANE_B, "架空の声2"), said(LANE_A, "架空の声3", "proud")],
      twoLanes(),
    )

    expect(speechOf(state, LANE_A)).toEqual({ text: "架空の声3", expression: "proud" })
    expect(speechOf(state, LANE_B)).toEqual({ text: "架空の声2", expression: "default" })
  })

  it("メインのセリフの記録・表情・API の不調の印は変わらない", () => {
    const before = applied(
      [
        { kind: "speech", text: "架空のメインのセリフ", expression: "default" },
        { kind: "api-error", error: "rate_limit" },
      ],
      twoLanes(),
    )

    const after = applied([said(LANE_A, "架空の声", "proud")], before)

    expect(before.apiTrouble.kind).not.toBe("none")
    expect({ ...after, workflowRuns: [] }).toEqual({ ...before, workflowRuns: [] })
  })

  it("agent の状態が変わる写しが届いても、前の声が残る", () => {
    const state = applied([said(LANE_A, "架空の声"), copied(LANE_A, { state: "done" })], twoLanes())

    expect(state.workflowRuns[0]?.agents[0]?.state).toBe("done")
    expect(speechOf(state, LANE_A)).toEqual({ text: "架空の声", expression: "default" })
  })

  it("同じタスクを別の実行で再開すると、新しい実行に前の声が無い", () => {
    const resumed = laneOf("T-a", "wf-a2")
    const state = applied(
      [
        said(LANE_A, "架空の声"),
        running(LANE_B, resumed),
        laneStartedEvent(resumed),
        copied(resumed),
      ],
      twoLanes(),
    )

    expect(state.workflowRuns.map((run) => run.taskId)).toContain(resumed.run)
    expect(speechOf(state, resumed)).toBeUndefined()
  })

  it("次の依頼で、動いたまま持ち越したレーンの声は残り、終わったレーンの声は写しごと消える", () => {
    const state = applied(
      [said(LANE_A, "架空の声1"), said(LANE_B, "架空の声2"), running(LANE_A), REQUEST],
      twoLanes(),
    )

    expect(speechOf(state, LANE_A)).toEqual({ text: "架空の声1", expression: "default" })
    expect(state.workflowRuns.map((run) => run.taskId)).toEqual([LANE_A.run])
  })

  it("セッションが終わると、写しごと消える", () => {
    const state = applied(
      [said(LANE_A, "架空の声"), { kind: "session-ended", reason: "closed" }],
      twoLanes(),
    )

    expect(state.workflowRuns).toEqual([])
  })

  it("会話を消したあとは、今のレーンの実行で引ける声が無い", () => {
    const state = applied([said(LANE_A, "架空の声"), { kind: "conversation-cleared" }], twoLanes())

    expect(currentLaneWorkPlans(state.records)).toEqual({ own: [], carried: [] })
  })

  it("写しに無い実行の声は、写しの並びを元の参照のまま残す", () => {
    const before = twoLanes()

    const after = applied([said(laneOf("T-c", "wf-unknown"), "架空の声")], before)

    expect(after.workflowRuns).toBe(before.workflowRuns)
  })
})
