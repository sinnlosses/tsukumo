import { describe, expect, it } from "vitest"

import {
  laneCountedUntilOf,
  laneMeasuredOf,
  laneViewsOf,
} from "../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import type { TurnLane } from "../../../../../../src/browser/domain/turn-step.ts"
import type { BackgroundTask } from "../../../../../../src/shared/session-driver/background-task.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../src/shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../../../../src/shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../src/shared/session/workflow-run.ts"
import { LANE_PLAN, laneOf } from "../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../fixture/task-id.ts"

function turnLane(taskId: string, current: number): TurnLane {
  return {
    lane: laneOf(taskId, `wf-${taskId}`),
    plan: { kind: "planned", ...LANE_PLAN, current },
    trail: EMPTY_WORK_PLAN_TRAIL,
  }
}

const MAIN = {
  kind: "planned",
  phases: ["架空の着手", ["架空の索引の作り直し", "架空の並び順の調整"], "架空のマージ"],
  phaseIds: ["prep", "T-a", "T-b", "merge"],
  current: 1,
  finishedInGroup: ["架空の索引の作り直し"],
  phaseSummary: "",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
} satisfies LatestWorkPlan

const runningWorkflow = (taskId: string) =>
  ({
    taskId: checkedTaskId(`wf-${taskId}`),
    kind: "workflow",
    description: "架空の流れ",
  }) satisfies BackgroundTask

describe("laneViewsOf", () => {
  it("題はメインのワークプランで id がタスク ID のフェーズの名前、無ければタスク ID", () => {
    const views = laneViewsOf(
      [turnLane("T-a", 1), turnLane("T-b", 1), turnLane("T-c", 1)],
      MAIN,
      [],
    )

    expect(views.map((view) => view.title)).toEqual([
      "架空の索引の作り直し",
      "架空の並び順の調整",
      "T-c",
    ])
    expect(laneViewsOf([turnLane("T-a", 1)], { kind: "none" }, [])[0]?.title).toBe("T-a")
  })

  it("状態は実行がバックグラウンドタスクに残っているかと、レーンとメインのワークプランの位置で決まる", () => {
    const views = laneViewsOf(
      [turnLane("T-a", 3), turnLane("T-b", 1), turnLane("T-c", 3), turnLane("T-d", 1)],
      { ...MAIN, phaseIds: ["prep", "T-a", "T-c", "merge"] },
      [runningWorkflow("T-d")],
    )

    expect(views.map((view) => [view.lane.taskId, view.status])).toEqual([
      ["T-a", "merged"],
      ["T-b", "stopped"],
      ["T-c", "awaiting-merge"],
      ["T-d", "running"],
    ])
  })
})

describe("laneCountedUntilOf", () => {
  const run = (taskId: string): WorkflowRun => ({
    taskId: checkedTaskId(`wf-${taskId}`),
    ended: false,
    phases: [],
    agents: [
      {
        index: 0,
        agentId: "agent-0",
        label: "架空のレビュー役",
        phaseTitle: "impl-1",
        state: "done",
        startedAt: 1_000,
        durationMs: 2_000,
        steps: [],
        stepCount: 0,
      },
    ],
  })

  it("決着したレーンは実行の終わりで所要を閉じ、動いているレーンは渡した時刻まで数える", () => {
    const views = laneViewsOf([turnLane("T-b", 1), turnLane("T-d", 1)], MAIN, [
      runningWorkflow("T-d"),
    ])

    expect(
      views.map((view) => [view.status, laneCountedUntilOf(view, run(view.lane.taskId), 60_000)]),
    ).toEqual([
      ["stopped", 3_000],
      ["running", 60_000],
    ])
  })
})

describe("laneMeasuredOf", () => {
  const zero = { kind: "known", milliseconds: 0 } as const
  const [merged, running] = laneViewsOf(
    [turnLane("T-a", 3), turnLane("T-d", 1)],
    { ...MAIN, phaseIds: ["prep", "T-a", "T-d", "merge"] },
    [runningWorkflow("T-d")],
  )

  it("決着したレーンの 0 ミリ秒は測れた所要ではないので不明にし、測れた所要と動いているレーンはそのまま", () => {
    expect(merged && laneMeasuredOf(merged, zero)).toEqual({ kind: "unknown" })
    expect(merged && laneMeasuredOf(merged, { kind: "known", milliseconds: 2_000 })).toEqual({
      kind: "known",
      milliseconds: 2_000,
    })
    expect(running && laneMeasuredOf(running, zero)).toEqual(zero)
  })
})
