import { describe, expect, it } from "vitest"

import { laneStopReasonOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-stop-reason.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import type { WorkflowRun } from "../../../../../../../../src/shared/session/workflow-run.ts"
import type {
  WorkflowAgentState,
  WorkflowAgentStopReason,
} from "../../../../../../../../src/shared/session/workflow-step.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

function viewOf(status: LaneStatus): LaneView {
  return {
    lane: laneOf("T-b", "wf-b"),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status,
  }
}

type AgentSpec = {
  readonly state: WorkflowAgentState
  readonly startedAt?: number
  readonly stopReason?: WorkflowAgentStopReason
}

function runOf(...agents: readonly AgentSpec[]): WorkflowRun {
  return {
    taskId: checkedTaskId("wf-b"),
    ended: true,
    phases: [],
    agents: agents.map((agent, index) => ({
      index,
      phaseTitle: "impl-1",
      steps: [],
      stepCount: 0,
      ...agent,
    })),
  }
}

describe("laneStopReasonOf", () => {
  it("error のエージェントが2つあれば、後に始まったほうの失敗の語を言う", () => {
    const run = runOf(
      { state: "error", startedAt: 10, stopReason: "blocked" },
      { state: "error", startedAt: 20, stopReason: "stalled" },
    )

    expect(laneStopReasonOf(viewOf("stopped"), [run])).toBe("応答が止まった")
  })

  it("stopReason の無い error は「失敗した」", () => {
    expect(laneStopReasonOf(viewOf("stopped"), [runOf({ state: "error", startedAt: 1 })])).toBe(
      "失敗した",
    )
  })

  it("error のエージェントが無ければ空", () => {
    expect(laneStopReasonOf(viewOf("stopped"), [runOf({ state: "done", startedAt: 1 })])).toBe("")
  })

  it("実行が無ければ空", () => {
    expect(laneStopReasonOf(viewOf("stopped"), [])).toBe("")
  })
})
