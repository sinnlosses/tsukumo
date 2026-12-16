import { describe, expect, it } from "vitest"

import { laneRowOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-row.ts"
import type { LaneView } from "../../../../../../../../src/browser/domain/lane-view.ts"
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
    plan: { kind: "planned", ...LANE_PLAN, current: 2 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status,
  }
}

type AgentSpec = {
  readonly state: WorkflowAgentState
  readonly startedAt?: number
  readonly durationMs?: number
  readonly label?: string
  readonly agentType?: string
  readonly stopReason?: WorkflowAgentStopReason
}

function runOf(...agents: readonly AgentSpec[]): WorkflowRun {
  return {
    taskId: checkedTaskId("wf-b"),
    ended: false,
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

describe("laneRowOf の役", () => {
  it("動いているレーンは、走っているエージェントの label を言う", () => {
    const run = runOf({ state: "progress", startedAt: 1, label: "架空の実装役" })

    expect(laneRowOf(viewOf("running"), [run], 100).role).toBe("架空の実装役")
  })

  it("label が無ければ agentType の短い名を言う", () => {
    const run = runOf({ state: "progress", startedAt: 1, agentType: "架空:implementer" })

    expect(laneRowOf(viewOf("running"), [run], 100).role).toBe("implementer")
  })

  it("エージェントが全部 done なら空", () => {
    const run = runOf({ state: "done", startedAt: 1, durationMs: 5, label: "架空の実装役" })

    expect(laneRowOf(viewOf("running"), [run], 100).role).toBe("")
  })

  it("止めたレーンは止めた事情を言い、error が無ければ空", () => {
    const stalled = runOf({ state: "error", startedAt: 1, stopReason: "stalled" })
    const row = laneRowOf(viewOf("stopped"), [stalled], 100)

    expect(row.phaseName).toBe("架空の受け入れで止めた")
    expect(row.role).toBe("応答が止まった")
    expect(laneRowOf(viewOf("stopped"), [runOf({ state: "done", startedAt: 1 })], 100).role).toBe(
      "",
    )
  })

  it("済んだレーンは「マージ済み」・所要・空の位置・全部 done の区間", () => {
    const run = runOf({ state: "done", startedAt: 0, durationMs: 960_000 })
    const row = laneRowOf(viewOf("merged"), [run], 2_000_000)

    expect(row.phaseName).toBe("マージ済み")
    expect(row.role).toBe("16分00秒")
    expect(row.position).toBe("")
    expect(row.segments.every((segment) => segment.state === "done")).toBe(true)
  })
})

describe("laneRowOf の区間", () => {
  it("計画のフェーズの数だけあり、今のフェーズが current", () => {
    const row = laneRowOf(viewOf("running"), [], 0)

    expect(row.segments).toHaveLength(4)
    expect(row.segments.map((segment) => segment.state)).toEqual([
      "done",
      "done",
      "current",
      "upcoming",
    ])
  })
})
