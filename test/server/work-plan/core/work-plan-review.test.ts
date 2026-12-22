import { describe, expect, it } from "vitest"

import { createWorkPlanReview } from "../../../../src/server/work-plan/core/work-plan-review.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import {
  finishedPhaseCount,
  type LatestWorkPlan,
  phaseCount,
  type WorkPlanClosing,
  type WorkPlanStanding,
} from "../../../../src/shared/session/work-plan.ts"
import { reportEvent } from "../../../fixture/report-event.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { handedBack, REQUEST, SUMMARY } from "../../../fixture/work-plan-review.ts"
import { WORK_PLAN_SCENES } from "../../../fixture/work-plan-scene.ts"

const PHASES = ["架空のフェーズA", "架空のフェーズB", "架空のフェーズC"]

const planOf = (current: number): Extract<SessionEvent, { kind: "work-plan" }> => ({
  kind: "work-plan",
  delegatedRange: { kind: "none" },
  phases: PHASES,
  current,
  finishedInGroup: [],
  phaseSummary: current > 0 ? SUMMARY : "",
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
  phaseIds: [],
})

/** `work_plan` ツールの引数の形（範囲を渡さない）。 */
const inputOf = (current: number) => {
  const { kind: _, delegatedRange: __, awaitingSummary: ___, ...input } = planOf(current)
  return input
}

describe("差し戻しの記録（gate-refused）", () => {
  const workPlanCalled = (toolUseId: string): SessionEvent => {
    const { kind: _, ...plan } = planOf(1)
    return { kind: "work-plan-called", toolUseId: checkedToolUseId(toolUseId), plan }
  }
  const finishedOf = (toolUseId: string, isError: boolean): SessionEvent => ({
    kind: "tool-finished",
    toolUseId: checkedToolUseId(toolUseId),
    content: "架空の結果",
    isError,
  })

  it("差し戻した work_plan は、判定の kind を理由の名前にして結果の直後に出す", () => {
    const review = createWorkPlanReview()
    review.pass(REQUEST)
    expect(review.judge({ phases: "架空" }).kind).toBe("malformed")
    review.pass(workPlanCalled("toolu_w1"))

    expect(review.pass(finishedOf("toolu_w1", true))).toEqual([
      finishedOf("toolu_w1", true),
      {
        kind: "gate-refused",
        source: "work-plan",
        reason: "malformed",
        role: "main",
        mode: "reject",
      },
    ])
  })

  it("受け付けた work_plan と、判定を経ずに isError で返った work_plan は出さない", () => {
    const review = createWorkPlanReview()
    review.pass(REQUEST)
    review.pass(workPlanCalled("toolu_w1"))

    expect(review.pass(finishedOf("toolu_w1", true))).toEqual([finishedOf("toolu_w1", true)])
  })
})

const DELEGATED: SessionEvent = {
  kind: "tool-started",
  toolUseId: checkedToolUseId("toolu_agent"),
  name: "Agent",
  input: { prompt: "架空の委譲。", run_in_background: true },
  parentToolUseId: undefined,
}

const reportOf = (workPlanClosing: WorkPlanClosing): SessionEvent =>
  reportEvent({ workPlanClosing })

describe("WorkPlanReview の判定", () => {
  it("stopped のフェーズの結果を渡した agent だけを、申告済みとして覚える", () => {
    const review = createWorkPlanReview()

    review.routePhaseResult({ agentId: "agent-a", toolInput: { outcome: "finished" } })
    review.routePhaseResult({
      agentId: "agent-b",
      toolInput: { outcome: "stopped", reason: "架空の理由" },
    })

    expect([review.declaredStopped("agent-a"), review.declaredStopped("agent-b")]).toEqual([
      false,
      true,
    ])
  })

  it("同じフェーズの並びのまま位置を2つ以上進めると差し戻し、1つずつなら通す", () => {
    const review = createWorkPlanReview()

    expect(review.judge(inputOf(0)).kind).toBe("accepted")
    expect(review.judge(inputOf(2)).kind).toBe("skipped-phase")
    expect(review.judge(inputOf(1)).kind).toBe("accepted")
    expect(review.judge(inputOf(2)).kind).toBe("accepted")
  })

  it("current が要素の数に等しい呼び出しは closed-by-plan で差し戻し、並列のフェーズは1要素に数える", () => {
    const review = createWorkPlanReview()
    const group = ["架空の計画", ["架空の実装A", "架空の実装B"], "架空のレビュー"]
    review.judge({ phases: group, current: 0 })

    expect(review.judge({ phases: group, current: 3, phaseSummary: SUMMARY }).kind).toBe(
      "closed-by-plan",
    )
    expect(review.judge({ phases: group, current: 2, phaseSummary: SUMMARY }).kind).toBe(
      "skipped-phase",
    )
    expect(review.judge({ phases: group, current: 1, phaseSummary: SUMMARY }).kind).toBe("accepted")
    expect(
      review.judge({
        phases: group,
        current: 1,
        finishedInGroup: ["架空の実装A"],
        phaseSummary: SUMMARY,
      }).kind,
    ).toBe("accepted")
    expect(review.judge({ phases: group, current: 2, phaseSummary: SUMMARY }).kind).toBe("accepted")
    expect(review.judge({ phases: PHASES, current: 3, phaseSummary: SUMMARY }).kind).toBe(
      "closed-by-plan",
    )
  })

  it("並列のフェーズの中のフェーズは後ろの番号から1つずつ済ませても通り、残りの数が減っていく", () => {
    const grouped = ["架空のフェーズA", ["架空のフェーズB", "架空のフェーズC"], "架空のフェーズD"]
    const review = createWorkPlanReview()
    const judge = (current: number, finishedInGroup: readonly string[]) =>
      review.judge({ phases: grouped, current, finishedInGroup, phaseSummary: SUMMARY }).kind

    review.judge({ phases: grouped, current: 0 })
    expect(judge(1, [])).toBe("accepted")
    expect(judge(1, ["架空のフェーズC"])).toBe("accepted")
    expect(review.standing()).toEqual({ kind: "planned", remaining: 2 })
    expect(judge(2, [])).toBe("accepted")
    expect(review.standing()).toEqual({ kind: "planned", remaining: 1 })
  })

  it("並列のフェーズの中のフェーズを1回で2つ済ませる呼び出しは差し戻し、途中でまとめが空なら summary-missing で差し戻す", () => {
    const grouped = ["架空のフェーズA", ["架空のフェーズB", "架空のフェーズC"], "架空のフェーズD"]
    const review = createWorkPlanReview()
    review.judge({ phases: grouped, current: 0 })
    review.judge({ phases: grouped, current: 1, phaseSummary: SUMMARY })

    expect(review.judge({ phases: grouped, current: 2, phaseSummary: SUMMARY }).kind).toBe(
      "skipped-phase",
    )
    expect(
      review.judge({ phases: grouped, current: 1, finishedInGroup: ["架空のフェーズB"] }).kind,
    ).toBe("summary-missing")
  })

  it("フェーズの並びを組み替えた呼び出しは、位置がどこでも通す", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))

    expect(
      review.judge({
        phases: ["架空のフェーズX", "架空のフェーズY"],
        current: 1,
        phaseSummary: SUMMARY,
      }).kind,
    ).toBe("accepted")
  })

  it("位置を戻す呼び出しとフェーズの並びの組み替えは、まとめが空でも通す", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.judge(inputOf(1))

    expect(review.judge({ phases: PHASES, current: 0 }).kind).toBe("accepted")
    expect(review.judge({ phases: ["架空のフェーズX", "架空のフェーズY"], current: 0 }).kind).toBe(
      "accepted",
    )
  })

  it("依頼のあとは、前の位置を忘れる", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    expect(review.judge(inputOf(2)).kind).toBe("skipped-phase")
    review.pass(REQUEST)
    expect(review.judge(inputOf(0)).kind).toBe("accepted")
    expect(review.judge(inputOf(1)).kind).toBe("accepted")
  })

  it("その依頼の最初が current 1 以上でも（範囲の有無によらず）差し戻さず、範囲の無い呼び出しでは前のフェーズを済んだフェーズに数える", () => {
    const review = createWorkPlanReview()

    expect(review.judge(inputOf(1)).kind).toBe("accepted")
    expect(review.standing()).toEqual({ kind: "planned", remaining: 2 })

    review.pass(REQUEST)
    expect(review.judge(inputOf(1)).kind).toBe("accepted")

    const ranged = createWorkPlanReview()
    expect(ranged.judge({ ...inputOf(1), delegatedRange: { first: 1, count: 2 } }).kind).toBe(
      "accepted",
    )
  })

  it("形の崩れた引数は malformed で差し戻す", () => {
    const review = createWorkPlanReview()

    expect(review.judge({ phases: PHASES, current: 9 }).kind).toBe("malformed")
    expect(review.judge({ current: 1, phaseSummary: SUMMARY }).kind).toBe("malformed")
  })

  it("途中でまとめが空なら summary-missing、3文以上でも受け付け、その他の崩れは malformed で差し戻す", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    const threeSentences = "一つ目。二つ目。三つ目。"

    expect(review.judge({ phases: PHASES, current: 1 }).kind).toBe("summary-missing")
    expect(review.judge({ phases: PHASES, current: 1, phaseSummary: " \n" }).kind).toBe(
      "summary-missing",
    )
    expect(review.judge({ phases: PHASES, current: 1, phaseSummary: threeSentences }).kind).toBe(
      "accepted",
    )
    expect(review.judge({ phases: PHASES, current: 9, phaseSummary: threeSentences }).kind).toBe(
      "malformed",
    )
    expect(review.judge({ phases: PHASES, current: 9 }).kind).toBe("malformed")
  })

  it("範囲の無いワークプランでは、phase_result を受けても位置は動かず、範囲の無い呼び出しは今の位置の次から count フェーズの範囲を確定する", () => {
    const review = createWorkPlanReview()
    review.pass(REQUEST)
    review.judge(inputOf(0))
    const passed = [DELEGATED, handedBack()].flatMap(review.pass)
    review.judgeResult({ phase: 1, count: 1, outcome: "finished" })

    expect(passed.map((event) => event.kind)).toEqual(["tool-started"])
    expect(review.standing()).toEqual({ kind: "planned", remaining: 3 })
    expect(review.judge(inputOf(1)).kind).toBe("accepted")
    expect(review.delegatedRange()).toEqual({ kind: "range", first: 2, count: 1 })
  })
})

describe("WorkPlanReview の立ち位置", () => {
  it("受け付けたワークプランの残りのフェーズの数を返し、全部済みなら 0", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.judge(inputOf(1))
    expect(review.standing()).toEqual({ kind: "planned", remaining: 2 })
    review.judge(inputOf(2))
    expect(review.standing()).toEqual({ kind: "planned", remaining: 1 })
  })

  it("差し戻したあとは rejected になり、受け付けた呼び出しで応えると消える", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.judge(inputOf(2))
    expect(review.standing()).toEqual({ kind: "rejected" })

    review.judge(inputOf(1))
    expect(review.standing()).toEqual({ kind: "planned", remaining: 2 })
  })

  it("差し戻しの覚えはターンの区切りで戻る", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.judge(inputOf(2))
    review.pass({ kind: "turn-finished", outcome: { kind: "completed" } })

    expect(review.standing()).toEqual({ kind: "planned", remaining: 3 })
  })

  it("最後のフェーズで finished の report が流れると、残りが 0 になる", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.judge(inputOf(1))
    review.judge(inputOf(2))
    review.pass(reportOf("finished"))

    expect(review.standing()).toEqual({ kind: "planned", remaining: 0 })
    expect(review.planMissing()).toBe(false)
  })

  it("stopped の report では位置が動かず、フェーズが2つ以上残った finished の report は残りを飛ばして閉じる", () => {
    const stopped = createWorkPlanReview()
    stopped.judge(inputOf(0))
    stopped.judge(inputOf(1))
    stopped.judge(inputOf(2))
    stopped.pass(reportOf("stopped"))
    const early = createWorkPlanReview()
    early.judge(inputOf(0))
    early.judge(inputOf(1))
    early.pass(reportOf("finished"))

    expect(stopped.standing()).toEqual({ kind: "planned", remaining: 1 })
    expect(early.standing()).toEqual({ kind: "planned", remaining: 0 })
  })
})

describe("WorkPlanReview の planMissing", () => {
  it("初期は真で、受け付けた work_plan で偽になる", () => {
    const review = createWorkPlanReview()
    expect(review.planMissing()).toBe(true)

    review.judge(inputOf(0))
    expect(review.planMissing()).toBe(false)
  })

  it("差し戻された work_plan だけでは真のまま", () => {
    const review = createWorkPlanReview()

    expect(review.judge({ phases: PHASES, current: 9 }).kind).toBe("malformed")
    expect(review.planMissing()).toBe(true)
  })

  it("受け付けたあとの request で真に戻る", () => {
    const review = createWorkPlanReview()
    review.judge(inputOf(0))
    review.pass(REQUEST)

    expect(review.planMissing()).toBe(true)
  })

  it("返却で gateRaised が立っても偽のまま", () => {
    const review = createWorkPlanReview()
    review.pass(REQUEST)
    review.judge(inputOf(0))
    review.pass(handedBack())

    expect(review.gateRaised()).toBe(true)
    expect(review.planMissing()).toBe(false)
  })
})

describe("WorkPlanReview の今のワークプラン", () => {
  const standingOf = (plan: LatestWorkPlan): WorkPlanStanding =>
    plan.kind === "none"
      ? { kind: "none" }
      : { kind: "planned", remaining: phaseCount(plan.phases) - finishedPhaseCount(plan) }

  it.each(WORK_PLAN_SCENES)("$name", ({ events, plan }) => {
    const review = createWorkPlanReview()
    for (const event of events) {
      if (event.kind === "work-plan") {
        const { kind: _, delegatedRange, ...input } = event
        expect(
          review.judge(delegatedRange.kind === "range" ? { ...input, delegatedRange } : input).kind,
        ).toBe("accepted")
      } else if (event.kind === "delegate-returned") {
        const { handback } = event
        if (handback.kind === "phase-done" && handback.position.kind === "numbered") {
          const { phase, count } = handback.position
          review.judgeResult({ phase, count, outcome: "finished" })
        }
      } else {
        review.pass(event)
      }
    }

    expect(review.standing()).toEqual(standingOf(plan))
  })
})
