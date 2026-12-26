import { describe, expect, it } from "vitest"

import { answerPhaseResultCall } from "../../../../src/server/work-plan/core/phase-result-tool.ts"
import {
  createWorkPlanReview,
  type WorkPlanReview,
} from "../../../../src/server/work-plan/core/work-plan-review.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { LANE_PLAN, laneOf } from "../../../fixture/lane.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { REQUEST, SUMMARY } from "../../../fixture/work-plan-review.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

/** レーンの並びと同じ id を持つメインのワークプラン（レーンの返却や写しがメインに通れば動いてしまう並び）。 */
const SAME_IDS_MAIN = {
  phases: [
    { id: "plan", name: "架空の計画" },
    { id: "impl-1", name: "架空の実装" },
    { id: "accept", name: "架空の受け入れ" },
    { id: "ship", name: "架空の送り出し" },
  ],
  current: 0,
  delegatedRange: { first: 1, count: 2 },
}

/** レーンの組を並列のフェーズに持つメインのワークプラン。 */
const LANE_GROUP_MAIN = {
  phases: [
    [
      { id: "T-a", name: "架空のタスクA" },
      { id: "T-b", name: "架空のタスクB" },
    ],
  ],
  current: 0,
}

const reviewWith = (main: object): WorkPlanReview => {
  const review = createWorkPlanReview()
  review.pass(REQUEST)
  review.judge(main)
  return review
}

/** isolated の起動を預け、同じ呼び出しの走り出しを流す。返すのは `pass` が出したイベント。 */
const launch = (review: WorkPlanReview, taskId: string, run: string): readonly SessionEvent[] => {
  const toolUseId = checkedToolUseId(`toolu_launch_${run}`)
  review.holdLaunch(toolUseId, { taskId: laneOf(taskId, run).taskId, plan: LANE_PLAN })
  return review.pass({ kind: "workflow-started", taskId: checkedTaskId(run), toolUseId })
}

const copy = (review: WorkPlanReview, run: string, agentId: string, phaseTitle: string) => {
  review.pass({
    kind: "workflow-progress",
    progress: {
      taskId: checkedTaskId(run),
      phases: [],
      agents: [{ index: 0, agentId, state: "start", phaseTitle }],
    },
  })
}

const mainCurrentOf = (review: WorkPlanReview) => {
  const plan = review.latestPlan()
  return plan.kind === "planned" ? plan.current : undefined
}

const finished = (step: string) => ({ step, outcome: "finished", summary: SUMMARY })

describe("WorkPlanReview のレーン", () => {
  it("預けた isolated の起動の走り出しで lane-started を出し、預けていない起動の走り出しは今どおり捨てる", () => {
    const review = reviewWith(LANE_GROUP_MAIN)

    expect(launch(review, "T-a", "wf-a")).toEqual([
      { kind: "lane-started", lane: LANE_A, plan: LANE_PLAN },
    ])
    expect(
      review.pass({
        kind: "workflow-started",
        taskId: checkedTaskId("wf-other"),
        toolUseId: checkedToolUseId("toolu_not_held"),
      }),
    ).toEqual([])
  })

  it("同じタスクのレーンが走っているあいだだけタスクの ID を返し、預かっただけの起動は数えず、完了の知らせのあとは返さない", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    expect(review.runningLaneTaskIds()).toEqual([])

    review.holdLaunch(checkedToolUseId("toolu_held"), { taskId: LANE_A.taskId, plan: LANE_PLAN })
    expect(review.runningLaneTaskIds()).toEqual([])

    launch(review, "T-b", "wf-b")
    expect(review.runningLaneTaskIds()).toContain("T-b")

    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-b") })
    expect(review.runningLaneTaskIds()).not.toContain("T-b")
  })

  it("レーンの完了の知らせの注記にはタスクの ID が出て、レーンでないワークフロースクリプトの注記は今の文のまま。印が下りるとタスクの ID も忘れる", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    review.pass({
      kind: "workflow-started",
      taskId: checkedTaskId("wf-plain"),
      toolUseId: checkedToolUseId("toolu_plain"),
    })

    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    expect(review.gateLaneTaskIds()).toEqual(["T-a"])
    expect(review.takeHandbackNote()).toContain("レーン T-a のワークフロースクリプトが完了した")

    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-plain") })
    expect(review.gateLaneTaskIds()).toEqual(["T-a"])
    const plainNote = review.takeHandbackNote()
    expect(plainNote).toContain("ワークフロースクリプトが完了した。ワークフロースクリプトの中")
    expect(plainNote).not.toContain("レーン")

    review.judge(LANE_GROUP_MAIN)
    expect(review.gateLaneTaskIds()).toEqual([])
  })

  it("レーンの agent の latestPlan はそのレーンのワークプランを返し、写しに無い agent とメインはメインのワークプランを返す", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")

    const lanePlan = review.latestPlan("agent-a")
    expect(lanePlan.kind === "planned" ? lanePlan.phaseIds : []).toEqual(LANE_PLAN.phaseIds)
    expect(review.latestPlan("agent-unknown")).toEqual(review.latestPlan())
    expect(review.latestPlan()).not.toEqual(lanePlan)
  })

  it("2つの実行から交互に届く phase_result を、それぞれのレーンのワークプランへ返し、メインのワークプランは動かさない", () => {
    const review = reviewWith(SAME_IDS_MAIN)
    launch(review, "T-a", "wf-a")
    launch(review, "T-b", "wf-b")
    copy(review, "wf-a", "agent-a", "impl-1")
    copy(review, "wf-b", "agent-b", "impl-1")
    const events: SessionEvent[] = []
    const callA = checkedToolUseId("toolu_result_a")
    const callB = checkedToolUseId("toolu_result_b")
    const answer = (toolUseId: typeof callA) =>
      answerPhaseResultCall(
        { judgePhaseResult: review.judgeResult },
        finished("impl-1"),
        (event) => {
          events.push(event)
        },
        toolUseId,
      )

    expect(review.routePhaseResult({ agentId: "agent-a", toolUseId: callA })).toEqual({
      kind: "lane",
      lane: LANE_A,
      phaseIds: LANE_PLAN.phaseIds,
    })
    expect(review.routePhaseResult({ agentId: "agent-b", toolUseId: callB }).kind).toBe("lane")
    expect(answer(callB).isError).toBe(false)
    expect(answer(callA).isError).toBe(false)

    const handback = {
      kind: "phase-done",
      position: { kind: "step", step: "impl-1" },
      summary: SUMMARY,
    }
    expect(events).toEqual([
      { kind: "lane-returned", lane: LANE_B, handback },
      { kind: "lane-returned", lane: LANE_A, handback },
    ])
    expect(mainCurrentOf(review)).toBe(1)
  })

  it("レーンの実行の写しはレーンのワークプランだけを進め、同じ id のフェーズを持つメインのワークプランを動かさない", () => {
    const review = reviewWith(SAME_IDS_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "accept")
    const call = checkedToolUseId("toolu_result_a")
    review.routePhaseResult({ agentId: "agent-a", toolUseId: call })

    expect(mainCurrentOf(review)).toBe(1)
    expect(review.judgeResult(finished("impl-1"), call).kind).toBe("out-of-order")

    copy(review, "wf-main", "agent-main", "accept")

    expect(mainCurrentOf(review)).toBe(2)
  })

  it("レーンの番号つきの返却は、メインの範囲の確定に使う返却の数に混ざらない", () => {
    const pendingMain = { ...SAME_IDS_MAIN, delegatedRange: { first: 1 } }
    const review = reviewWith(pendingMain)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")
    const call = checkedToolUseId("toolu_result_a")
    review.routePhaseResult({ agentId: "agent-a", toolUseId: call })

    expect(review.judgeResult({ phase: 1, count: 2, outcome: "finished" }, call)).toMatchObject({
      kind: "accepted",
      moved: true,
      destination: { kind: "lane", lane: LANE_A },
    })
    expect(review.judge(pendingMain).kind).toBe("accepted")
    expect(review.delegatedRange()).toEqual({ kind: "pending", first: 1 })
  })

  it("写しに無い agent の phase_result は、レーンの実行が走っているあいだ agent ごとに1回だけ打ち直させる", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    const route = (callId: string) =>
      review.routePhaseResult({ agentId: "agent-new", toolUseId: checkedToolUseId(callId) })

    expect(route("toolu_first")).toEqual({ kind: "retry" })
    expect(route("toolu_second")).toEqual({ kind: "main", phaseIds: ["T-a", "T-b"] })
  })

  it("レーンの実行が終わったあとと、レーンが無いあいだは、写しに無い agent を打ち直させない", () => {
    const ended = reviewWith(LANE_GROUP_MAIN)
    launch(ended, "T-a", "wf-a")
    ended.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    const unlaned = reviewWith(LANE_GROUP_MAIN)
    const call = { agentId: "agent-new", toolUseId: checkedToolUseId("toolu_result") }

    expect(ended.routePhaseResult(call).kind).toBe("main")
    expect(unlaned.routePhaseResult(call).kind).toBe("main")
  })

  it("レーンへ預けていない呼び出しはメインの経路で判定し、メインの並びに無いレーンの step は差し戻す", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")

    expect(review.judgeResult(finished("impl-1")).kind).toBe("unknown-step")
    expect(review.judgeResult(finished("impl-1"), checkedToolUseId("toolu_not_routed")).kind).toBe(
      "unknown-step",
    )
  })

  it("レーンの agent の呼び出しだけを、そのレーンへ預け、1回引き当てたら忘れる", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")
    copy(review, "wf-plain", "agent-plain", "impl-1")
    const callA = checkedToolUseId("toolu_a")
    const callPlain = checkedToolUseId("toolu_plain_call")
    const callUnknown = checkedToolUseId("toolu_unknown")
    review.holdLaneCall({ agentId: "agent-a", toolUseId: callA })
    review.holdLaneCall({ agentId: "agent-plain", toolUseId: callPlain })
    review.holdLaneCall({ agentId: "agent-unknown", toolUseId: callUnknown })

    expect(review.takeLaneCall(callPlain)).toBeUndefined()
    expect(review.takeLaneCall(callUnknown)).toBeUndefined()
    expect(review.takeLaneCall()).toBeUndefined()
    expect(review.takeLaneCall(callA)).toEqual(LANE_A)
    expect(review.takeLaneCall(callA)).toBeUndefined()
  })

  it("依頼で、預けた呼び出しを忘れる", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")
    const call = checkedToolUseId("toolu_a")
    review.holdLaneCall({ agentId: "agent-a", toolUseId: call })
    review.pass(REQUEST)

    expect(review.takeLaneCall(call)).toBeUndefined()
  })

  it("依頼で、決着済みのレーンを忘れ、前の依頼のレーンの agent の呼び出しはメインの経路にする", () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    review.pass(REQUEST)
    review.pass(REQUEST)

    expect(
      review.routePhaseResult({ agentId: "agent-a", toolUseId: checkedToolUseId("toolu_r") }),
    ).toEqual({ kind: "main", phaseIds: [] })
  })
})

describe("WorkPlanReview の持ち越したレーン", () => {
  const carriedReview = () => {
    const review = reviewWith(LANE_GROUP_MAIN)
    launch(review, "T-a", "wf-a")
    copy(review, "wf-a", "agent-a", "impl-1")
    review.pass(REQUEST)
    return review
  }

  it("依頼のあとも、持ち越したレーンの写しと phase_result はそのレーンへ行き、メインのワークプランを動かさない", () => {
    const review = carriedReview()
    const call = checkedToolUseId("toolu_carried")
    review.judge(SAME_IDS_MAIN)
    const before = mainCurrentOf(review)

    expect(review.routePhaseResult({ agentId: "agent-a", toolUseId: call })).toEqual({
      kind: "lane",
      lane: LANE_A,
      phaseIds: LANE_PLAN.phaseIds,
    })
    expect(review.judgeResult(finished("impl-1"), call)).toMatchObject({
      kind: "accepted",
      moved: true,
      destination: { kind: "lane", lane: LANE_A },
    })
    expect(mainCurrentOf(review)).toBe(before)
  })

  it("持ち越したレーンの完了で委譲ゲートが立たず、ワークプランが無くても注記の行が出る", () => {
    const review = carriedReview()

    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })

    expect(review.gateRaised()).toBe(false)
    expect(review.gateLaneTaskIds()).toEqual([])
    expect(review.takeHandbackNote()).toContain("前の依頼のレーン T-a が完了した")
  })

  it("持ち越したレーンが走っていても、今の依頼のレーンの立ち位置には数えない", () => {
    const review = carriedReview()
    review.judge(SAME_IDS_MAIN)

    expect(review.runningLaneTaskIds()).toEqual(["T-a"])
    expect(review.standing()).not.toHaveProperty("lanes")
  })

  it("決着していない持ち越したレーンのタスクの ID を含む work_plan は差し戻し、止めたレーンは通す", () => {
    const review = carriedReview()

    expect(review.judge(LANE_GROUP_MAIN)).toEqual({ kind: "carried-lane", taskIds: ["T-a"] })

    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    expect(review.judge(LANE_GROUP_MAIN).kind).toBe("accepted")
  })

  it("次の依頼では、実行の終わった持ち越したレーンを忘れる", () => {
    const review = carriedReview()
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    review.pass(REQUEST)

    expect(review.judge(LANE_GROUP_MAIN).kind).toBe("accepted")
  })
})
