import { describe, expect, it } from "vitest"

import {
  shownActivitySourceOf,
  shownLaneOf,
  type ShownLane,
} from "../../../../../../src/browser/components/page/conversation/domain/shown-lane.ts"
import type { WorkActivitySource } from "../../../../../../src/browser/components/page/conversation/domain/work-source-pick.ts"
import type { LanePick } from "../../../../../../src/browser/components/page/conversation/stores/lane-pick.ts"
import type { LaneView } from "../../../../../../src/browser/domain/lane-view.ts"
import type { BackgroundTask } from "../../../../../../src/shared/session-driver/background-task.ts"
import type { LaneStatus } from "../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../src/shared/session/work-plan-trail.ts"
import type { WorkflowStep } from "../../../../../../src/shared/session/workflow-step.ts"
import { checkedLaneTaskId, LANE_PLAN, laneOf } from "../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../fixture/tool-use-id.ts"

const EXCHANGE = 3

function viewOf(taskId: string, status: LaneStatus): LaneView {
  return {
    lane: laneOf(taskId, `wf-${taskId}`),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: `架空の題 ${taskId}`,
    status,
  }
}

function stepOf(taskId: string, startedAt: number): WorkflowStep {
  return {
    taskId: checkedTaskId(`wf-${taskId}`),
    agentId: `agent-${taskId}`,
    toolUseId: checkedToolUseId(`tu-${taskId}-${String(startedAt)}`),
    name: "Read",
    input: { file_path: "/架空/ファイル.ts" },
    cwd: "/架空/作業",
    startedAt,
    running: true,
  }
}

function picked(
  taskId: string,
  settledWhenPicked = false,
  exchange = EXCHANGE,
  run = `wf-${taskId}`,
): LanePick {
  return {
    kind: "picked",
    exchange,
    taskId: checkedLaneTaskId(taskId),
    run: checkedTaskId(run),
    settledWhenPicked,
  }
}

const FOLLOW: LanePick = { kind: "follow" }

function shownTaskId(lane: ShownLane): string {
  return lane.kind === "lane" ? lane.view.lane.taskId : "none"
}

describe("shownLaneOf", () => {
  it("レーンが無ければ出さない", () => {
    expect(shownLaneOf([], FOLLOW, EXCHANGE, [])).toEqual({ kind: "none" })
  })

  it("選ぶ前は、最も新しく手順が始まったレーンに追随し、手順が無ければ最後に開始したレーンを出す", () => {
    const views = [viewOf("T-a", "running"), viewOf("T-b", "running")]

    expect(shownTaskId(shownLaneOf(views, FOLLOW, EXCHANGE, []))).toBe("T-b")
    expect(
      shownTaskId(shownLaneOf(views, FOLLOW, EXCHANGE, [stepOf("T-a", 20), stepOf("T-b", 10)])),
    ).toBe("T-a")
  })

  it("決着したレーンには、手順が新しくても追随しない", () => {
    const steps = [stepOf("T-a", 10), stepOf("T-b", 20)]

    expect(
      shownTaskId(
        shownLaneOf([viewOf("T-a", "running"), viewOf("T-b", "stopped")], FOLLOW, EXCHANGE, steps),
      ),
    ).toBe("T-a")
  })

  it("全部のレーンが決着したら、選んだレーンがあってもレーンを出さない", () => {
    const views = [viewOf("T-a", "merged"), viewOf("T-b", "stopped")]

    expect(shownLaneOf(views, FOLLOW, EXCHANGE, [])).toEqual({ kind: "all-settled", views })
    expect(shownLaneOf(views, picked("T-b", true), EXCHANGE, [])).toEqual({
      kind: "all-settled",
      views,
    })
  })

  it("選んだレーンは、手順がほかのレーンで始まっても決着するまで保つ", () => {
    const steps = [stepOf("T-a", 10), stepOf("T-b", 20)]
    const running = [viewOf("T-a", "running"), viewOf("T-b", "running")]
    const settled = [viewOf("T-a", "stopped"), viewOf("T-b", "running")]

    expect(shownTaskId(shownLaneOf(running, picked("T-a"), EXCHANGE, steps))).toBe("T-a")
    expect(shownTaskId(shownLaneOf(settled, picked("T-a"), EXCHANGE, steps))).toBe("T-b")
  })

  it("決着したレーンを選んだら保ち、別のやり取りの選択は使わない", () => {
    const steps = [stepOf("T-a", 10), stepOf("T-b", 20)]
    const views = [viewOf("T-a", "merged"), viewOf("T-b", "running")]

    expect(shownTaskId(shownLaneOf(views, picked("T-a", true), EXCHANGE, steps))).toBe("T-a")
    expect(
      shownTaskId(shownLaneOf(views, picked("T-a", true, EXCHANGE - 1), EXCHANGE, steps)),
    ).toBe("T-b")
  })

  it("選んだレーンが止まって、同じタスク ID の新しい実行で動き出しても、古い選択には戻らず追随する", () => {
    const steps = [stepOf("T-a", 10), stepOf("T-b", 20)]
    const resumed: LaneView = { ...viewOf("T-a", "running"), lane: laneOf("T-a", "wf-T-a-2") }
    const views = [resumed, viewOf("T-b", "running")]

    expect(shownTaskId(shownLaneOf(views, picked("T-a"), EXCHANGE, steps))).toBe("T-b")
  })

  it("選んだレーンを再開した新しい実行を選び直したら、その実行を保つ", () => {
    const steps = [stepOf("T-a", 10), stepOf("T-b", 20)]
    const resumed: LaneView = { ...viewOf("T-a", "running"), lane: laneOf("T-a", "wf-T-a-2") }
    const views = [resumed, viewOf("T-b", "running")]

    expect(
      shownTaskId(shownLaneOf(views, picked("T-a", false, EXCHANGE, "wf-T-a-2"), EXCHANGE, steps)),
    ).toBe("T-a")
  })

  it("ほかのレーンは、出しているレーンを除いて開始の順に並ぶ", () => {
    const shownWith = (...others: readonly LaneView[]) =>
      shownLaneOf([...others, viewOf("T-z", "running")], picked("T-z"), EXCHANGE, [])

    expect(shownWith(viewOf("T-a", "running"), viewOf("T-b", "stopped"))).toMatchObject({
      others: [{ lane: { taskId: "T-a" } }, { lane: { taskId: "T-b" } }],
    })
    expect(shownWith()).toMatchObject({ others: [] })
  })
})

describe("shownActivitySourceOf", () => {
  const WORKFLOW_A = {
    taskId: checkedTaskId("wf-T-a"),
    kind: "workflow",
    description: "架空の流れ A",
  } satisfies BackgroundTask
  const WORKFLOW_B = {
    taskId: checkedTaskId("wf-T-b"),
    kind: "workflow",
    description: "架空の流れ B",
  } satisfies BackgroundTask
  const source = {
    turnStepList: {
      kind: "turn",
      steps: [],
      plan: { kind: "none" },
      trail: EMPTY_WORK_PLAN_TRAIL,
      lanes: [],
      carriedLanes: [],
    },
    reportDrafting: { kind: "idle" },
    backgroundTasks: [WORKFLOW_A, WORKFLOW_B],
    workflowSteps: [stepOf("T-a", 10), stepOf("T-b", 20)],
    workflowProgress: [],
    turn: { kind: "running", startedAt: 0 },
    apiTrouble: { kind: "none" },
    records: [],
    phaseNames: {},
    now: 30,
  } satisfies WorkActivitySource

  it("動いているレーンを出していれば、そのレーンの実行の手順とバックグラウンドタスクだけに絞る", () => {
    const lane = shownLaneOf(
      [viewOf("T-a", "running"), viewOf("T-b", "running")],
      picked("T-a"),
      EXCHANGE,
      [],
    )

    expect(shownActivitySourceOf(lane, source)).toMatchObject({
      workflowSteps: [{ taskId: "wf-T-a" }],
      backgroundTasks: [WORKFLOW_A],
    })
  })

  it.each(["awaiting-merge", "merged", "stopped"] as const)(
    "実行が終わったレーン（%s）を出しているときは、どのレーンの実行も源から外す",
    (status) => {
      const ended = shownLaneOf(
        [viewOf("T-a", status), viewOf("T-b", "running")],
        picked("T-a", true),
        EXCHANGE,
        [],
      )

      expect(shownTaskId(ended)).toBe("T-a")
      expect(shownActivitySourceOf(ended, source)).toMatchObject({
        workflowSteps: [],
        workflowProgress: [],
        backgroundTasks: [],
      })
    },
  )

  it("全部のレーンが決着したときは、源をそのまま使う", () => {
    const views = [viewOf("T-a", "stopped"), viewOf("T-b", "merged")]

    expect(shownActivitySourceOf({ kind: "all-settled", views }, source)).toBe(source)
  })

  it("レーンの無い依頼は源をそのまま使う", () => {
    expect(shownActivitySourceOf({ kind: "none" }, source)).toBe(source)
  })
})
