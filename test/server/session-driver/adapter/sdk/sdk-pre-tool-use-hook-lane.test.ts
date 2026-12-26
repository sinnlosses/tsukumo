import { describe, expect, it } from "vitest"

import { createWorkPlanReview } from "../../../../../src/server/work-plan/core/work-plan-review.ts"
import { LANE_PLAN, laneOf } from "../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../fixture/task-id.ts"
import { runPreToolUse } from "../../../../fixture/tool-use-hook-table.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"
import { REQUEST } from "../../../../fixture/work-plan-review.ts"

/** 2つのレーンを走らせ、レーン A の完了の知らせまで流したワークプランの審査。 */
const reviewWithFinishedLaneA = () => {
  const review = createWorkPlanReview()
  review.pass(REQUEST)
  review.judge({
    phases: [
      [
        { id: "T-a", name: "架空のタスクA" },
        { id: "T-b", name: "架空のタスクB" },
      ],
    ],
    current: 0,
  })
  ;[
    ["T-a", "wf-a"],
    ["T-b", "wf-b"],
  ].forEach(([taskId = "", run = ""]) => {
    const toolUseId = checkedToolUseId(`toolu_launch_${run}`)
    review.holdLaunch(toolUseId, { taskId: laneOf(taskId, run).taskId, plan: LANE_PLAN })
    review.pass({ kind: "workflow-started", taskId: checkedTaskId(run), toolUseId })
  })
  review.pass({
    kind: "workflow-progress",
    progress: {
      taskId: checkedTaskId("wf-b"),
      phases: [],
      agents: [{ index: 0, agentId: "agent-b", state: "start", phaseTitle: "impl-1" }],
    },
  })
  review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
  return review
}

describe("preToolUseHooks（レーンの委譲ゲート）", () => {
  const ports = (review: ReturnType<typeof createWorkPlanReview>) => ({
    gateRaised: review.gateRaised,
    gateLaneTaskIds: review.gateLaneTaskIds,
    bandPosition: review.bandPosition,
    latestPlan: review.latestPlan,
    workflowAgentPhase: review.workflowAgentPhase,
    routePhaseResult: review.routePhaseResult,
  })

  it("レーン A の返却で立った印は、メインの作業のツールをレーン A のタスクの ID つきで拒み、レーン B の agent の作業のツールは通す", async () => {
    const review = reviewWithFinishedLaneA()

    expect(review.gateRaised()).toBe(true)
    expect(await runPreToolUse("Bash", { command: "ls" }, undefined, ports(review))).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("レーン T-a"),
      },
    })
    expect(await runPreToolUse("Bash", { command: "ls" }, "agent-b", ports(review))).toEqual({})
  })

  it("speak は、委譲先の呼び出しだけを agent と呼び出しの ID で預け、入力も可否も変えない", async () => {
    const held: unknown[] = []
    const setup = {
      holdLaneCall: (call: unknown) => {
        held.push(call)
      },
    }
    const speak = (agentId?: string) =>
      runPreToolUse("mcp__tsukumo__speak", { text: "架空の声" }, agentId, setup)

    expect([await speak(), await speak("agent-b")]).toEqual([{}, {}])
    expect(held).toEqual([{ agentId: "agent-b", toolUseId: "t-1" }])
  })

  it("行き先が lane の phase_result は、step も phase も無い入力に、そのレーンの phaseIds にある agent のフェーズを step として補う", async () => {
    const review = reviewWithFinishedLaneA()

    expect(
      await runPreToolUse(
        "mcp__tsukumo__phase_result",
        { outcome: "finished" },
        "agent-b",
        ports(review),
      ),
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { outcome: "finished", step: "impl-1" },
      },
    })
  })
})
