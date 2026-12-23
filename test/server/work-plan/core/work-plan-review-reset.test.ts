// `WorkPlanReview.pass` に流すイベントごとに、覚えのどれが戻りどれが残るか。

import { describe, expect, it } from "vitest"

import {
  PHASE_RESULT_MISSING_HANDBACK_LINE,
  RESULT_CALLED_HANDBACK_LINE,
} from "../../../../src/server/work-plan/core/band-position.ts"
import {
  createWorkPlanReview,
  type WorkPlanReview,
} from "../../../../src/server/work-plan/core/work-plan-review.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { parseWorkPlan } from "../../../../src/shared/session/work-plan.ts"
import { LANE_PLAN, laneOf } from "../../../fixture/lane.ts"
import { sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { handedBack, REQUEST, SUMMARY } from "../../../fixture/work-plan-review.ts"

const TURN_STARTED: SessionEvent = { kind: "turn-started" }
const SESSION_INFO = sessionInfoEvent()
const TURN_FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

const FOUR = ["架空の計画", "架空の実装A", "架空の実装B", "架空のレビュー"]
const ranged = (current: number, phaseSummary = "") => ({
  phases: FOUR,
  current,
  phaseSummary,
  delegatedRange: { first: 1, count: 2 },
})
const unranged = (current: number, phaseSummary = "") => ({
  phases: FOUR,
  current,
  phaseSummary,
})

const started = (): WorkPlanReview => {
  const review = createWorkPlanReview()
  review.pass(REQUEST)
  review.judge(ranged(0))
  review.judge(ranged(1, SUMMARY))
  return review
}

const callOf = (input: unknown): SessionEvent => {
  const plan = parseWorkPlan(input)
  if (plan === undefined) {
    throw new Error("読める引数を渡す")
  }
  return { kind: "work-plan-called", toolUseId: checkedToolUseId("toolu_w"), plan }
}

/** `judge` を通さず、呼び出しとその結果を流す。返すのは結果で出たイベント。 */
const replay = (
  review: WorkPlanReview,
  input: unknown,
  between: readonly SessionEvent[] = [],
  isError = false,
): readonly SessionEvent[] => {
  const toolUseId = checkedToolUseId("toolu_w")
  review.pass(callOf(input))
  between.forEach(review.pass)
  return review.pass({ kind: "tool-finished", toolUseId, content: "ok", isError })
}

const launchLane = (review: WorkPlanReview) => {
  const toolUseId = checkedToolUseId("toolu_launch")
  review.holdLaunch(toolUseId, { taskId: laneOf("T-a", "wf-a").taskId, plan: LANE_PLAN })
  review.pass({ kind: "workflow-started", taskId: checkedTaskId("wf-a"), toolUseId })
}

describe("ターンの区切りのイベントと差し戻しの覚え", () => {
  it.each([TURN_STARTED, SESSION_INFO])("$kind で差し戻しの覚えが戻る", (event) => {
    const review = started()
    review.judge(ranged(3))
    review.pass(event)

    expect(review.standing()).toEqual({ kind: "planned", remaining: 3 })
  })

  it("request で差し戻しの覚えが戻る", () => {
    const review = started()
    review.judge(ranged(3))
    review.pass(REQUEST)

    expect(review.standing()).toEqual({ kind: "none" })
  })

  it.each([REQUEST, TURN_STARTED, SESSION_INFO, TURN_FINISHED])(
    "差し戻しの理由は $kind をまたいで残る",
    (event) => {
      const review = started()
      review.judge(ranged(3))
      review.pass(event)

      expect(replay(review, ranged(1, SUMMARY), [], true)).toContainEqual(
        expect.objectContaining({ kind: "gate-refused", reason: "summary-missing" }),
      )
    },
  )
})

describe("返却の印と注記", () => {
  it.each([SESSION_INFO, TURN_FINISHED])("$kind では戻らない", (event) => {
    const review = started()
    launchLane(review)
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    review.pass(event)

    expect(review.gateRaised()).toBe(true)
    expect(review.gateLaneTaskIds()).toEqual(["T-a"])
    expect(review.handbackNotePending()).toBe(true)
  })

  it.each([REQUEST, TURN_STARTED])("$kind で戻る", (event) => {
    const review = started()
    launchLane(review)
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-a") })
    review.pass(event)

    expect(review.gateRaised()).toBe(false)
    expect(review.gateLaneTaskIds()).toEqual([])
    expect(review.handbackNotePending()).toBe(false)
  })
})

describe("phase_result のまとめと数", () => {
  const summarized = () => {
    const review = started()
    review.judgeResult({ phase: 1, count: 2, outcome: "finished", summary: SUMMARY })
    return review
  }

  it.each([SESSION_INFO, TURN_FINISHED])("まとめを返した覚えは $kind では戻らない", (event) => {
    const review = summarized()
    review.pass(event)

    expect(review.judge(ranged(2)).kind).toBe("accepted")
  })

  it("まとめを返した覚えは turn-started で戻る", () => {
    const review = summarized()
    review.pass(TURN_STARTED)

    expect(review.judge(ranged(2)).kind).toBe("summary-missing")
  })

  it.each([
    { event: REQUEST, count: 2 },
    { event: TURN_STARTED, count: 2 },
    { event: SESSION_INFO, count: 3 },
    { event: TURN_FINISHED, count: 3 },
  ])("$event.kind のあとの範囲のフェーズの数は $count", ({ event, count }) => {
    const review = createWorkPlanReview()
    review.pass(REQUEST)
    review.judgeResult({ phase: 1, count: 3, outcome: "finished" })
    review.pass(event)
    review.judge(ranged(0))

    expect(review.delegatedRange()).toEqual({ kind: "range", first: 1, count })
  })
})

describe("phase_result の飛ばした印と呼んだ委譲先", () => {
  /** `phase_result` で印を付けたあと、位置を戻して受け付け済みのワークプランからは印を落とす。 */
  const marked = () => {
    const review = started()
    review.judgeResult({ phase: 1, count: 2, outcome: "skipped" })
    replay(review, ranged(1, SUMMARY))
    return review
  }

  it.each([TURN_STARTED, SESSION_INFO, TURN_FINISHED])("印は $kind では戻らない", (event) => {
    const review = marked()
    review.pass(event)
    replay(review, ranged(2, SUMMARY))

    expect(review.latestPlan()).toMatchObject({ skippedPhases: ["架空の実装A"] })
  })

  it("印は request で戻る", () => {
    const review = marked()
    review.pass(REQUEST)
    replay(review, ranged(2, SUMMARY))

    expect(review.latestPlan()).toMatchObject({ skippedPhases: [] })
  })

  const called = () => {
    const review = started()
    review.pass({ kind: "phase-result-called", delegate: checkedToolUseId("toolu_delegate") })
    return review
  }

  it.each([TURN_STARTED, SESSION_INFO, TURN_FINISHED])(
    "呼んだ委譲先の覚えは $kind では戻らない",
    (event) => {
      const review = called()
      review.pass(event)
      review.pass(handedBack())

      expect(review.takeHandbackNote()).toContain(RESULT_CALLED_HANDBACK_LINE)
    },
  )

  it("呼んだ委譲先の覚えは request で戻る", () => {
    const review = called()
    review.pass(REQUEST)
    review.judge(ranged(0))
    review.pass(handedBack())

    expect(review.takeHandbackNote()).toContain(PHASE_RESULT_MISSING_HANDBACK_LINE)
  })
})

describe("預かった work_plan の呼び出し", () => {
  it.each([REQUEST, TURN_STARTED, SESSION_INFO])("$kind をまたいで結果を待つ", (event) => {
    const review = createWorkPlanReview()

    expect(replay(review, unranged(0), [event]).map(({ kind }) => kind)).toEqual([
      "work-plan",
      "tool-finished",
    ])
  })

  it("turn-finished で、結果を待たずに直前へ出して忘れる", () => {
    const review = createWorkPlanReview()
    const toolUseId = checkedToolUseId("toolu_w")
    review.pass(callOf(unranged(0)))

    expect(review.pass(TURN_FINISHED).map(({ kind }) => kind)).toEqual([
      "work-plan",
      "turn-finished",
    ])
    expect(
      review
        .pass({ kind: "tool-finished", toolUseId, content: "ok", isError: false })
        .map(({ kind }) => kind),
    ).toEqual(["tool-finished"])
  })
})

describe("走っているワークフロースクリプト", () => {
  const running = () => {
    const review = started()
    review.pass({ kind: "workflow-started", taskId: checkedTaskId("wf-1") })
    return review
  }

  it.each([TURN_STARTED, SESSION_INFO, TURN_FINISHED])("$kind では忘れない", (event) => {
    const review = running()
    review.pass(event)
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-1") })

    expect(review.gateRaised()).toBe(true)
  })

  it("レーンでない実行は request で忘れる", () => {
    const review = running()
    review.pass(REQUEST)
    review.judge(ranged(0))
    review.pass({ kind: "task-notified", taskId: checkedTaskId("wf-1") })

    expect(review.gateRaised()).toBe(false)
  })
})

describe("依頼が変わっても残る覚え", () => {
  it.each([REQUEST, TURN_STARTED, SESSION_INFO, TURN_FINISHED])(
    "確定した範囲は $kind をまたいで残る",
    (event) => {
      const review = started()
      review.pass(event)

      expect(replay(review, unranged(0))[0]).toMatchObject({
        kind: "work-plan",
        delegatedRange: { kind: "range", first: 1, count: 2 },
      })
    },
  )

  it.each([REQUEST, TURN_STARTED, SESSION_INFO, TURN_FINISHED])(
    "写しの agent と stopped の申告は $kind をまたいで残る",
    (event) => {
      const review = started()
      review.pass({
        kind: "workflow-progress",
        progress: {
          taskId: checkedTaskId("wf-1"),
          phases: [],
          agents: [{ index: 0, agentId: "agent-1", state: "start", phaseTitle: "架空の題" }],
        },
      })
      review.routePhaseResult({
        agentId: "agent-1",
        toolInput: { outcome: "stopped", reason: "架空の理由" },
      })
      review.pass(event)

      expect(review.workflowAgentPhase("agent-1")).toBe("架空の題")
      expect(review.declaredStopped("agent-1")).toBe(true)
    },
  )
})
