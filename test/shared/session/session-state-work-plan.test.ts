import { describe, expect, it } from "vitest"

import { applyRestoredEvents } from "../../../src/server/session/core/event/restored-event.ts"
import type { DelegateReturn } from "../../../src/shared/session/delegate-return.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { currentWorkPlan } from "../../../src/shared/session/work-plan-fold.ts"
import type { WorkPlan, WorkPlanClosing } from "../../../src/shared/session/work-plan.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { apply } from "../../fixture/session-state.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"

function workPlanEvent(
  overrides: Partial<Extract<SessionEvent, { kind: "work-plan" }>> = {},
): SessionEvent {
  return {
    kind: "work-plan",
    phases: [],
    phaseIds: [],
    current: 0,
    finishedInGroup: [],
    phaseSummary: "",
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
    ...overrides,
  }
}

describe("applySessionEvent（委譲とワークプラン）", () => {
  const request = requestEvent()
  const PHASES = ["架空の計画", "架空のフェーズ1", "架空のフェーズ2", "架空のレビュー"]
  const mainPlan = (current: number, phaseSummary = ""): SessionEvent =>
    workPlanEvent({ phases: PHASES, current, phaseSummary })
  const currentOf = (state: SessionState) => {
    const plan = currentWorkPlan(state.records)
    return plan.kind === "planned" ? plan.current : undefined
  }

  it("委譲先の途中の通知（SendMessage）・返却（SubagentHandback）とバックグラウンドタスクの顔ぶれの変化では、帯は動かない", () => {
    const before = apply(request, mainPlan(1, "架空のまとめ。"))
    const after = apply(
      request,
      mainPlan(1, "架空のまとめ。"),
      {
        kind: "tool-started",
        toolUseId: checkedToolUseId("toolu_send"),
        name: "SendMessage",
        input: { to: "main", message: "状況 | 2/3 | 架空" },
        parentToolUseId: checkedToolUseId("toolu_sub"),
      },
      {
        kind: "tool-started",
        toolUseId: checkedToolUseId("toolu_handback"),
        name: "SubagentHandback",
        input: { message: "フェーズ 2/2 | 架空の返却。" },
        parentToolUseId: checkedToolUseId("toolu_sub"),
      },
      { kind: "background-tasks-changed", tasks: [] },
    )

    expect(currentOf(after)).toBe(currentOf(before))
  })
})

describe("applySessionEvent（委譲の返却で進むワークプラン）", () => {
  const request = requestEvent()
  const PHASES = ["架空の計画", "架空の実装A", "架空の実装B", "架空のレビュー"]
  const plan = (current: number, delegatedRange: WorkPlan["delegatedRange"]): SessionEvent =>
    workPlanEvent({
      phases: PHASES,
      current,
      phaseSummary: current > 0 ? "架空のまとめ。" : "",
      delegatedRange,
    })
  const RANGE = { kind: "range", first: 1, count: 2 } as const
  const returned = (handback: DelegateReturn): SessionEvent => ({
    kind: "delegate-returned",
    handback,
  })
  const done = (phase: number, summary = "架空の要約。"): DelegateReturn => ({
    kind: "phase-done",
    position: { kind: "numbered", phase, count: 2 },
    summary,
  })

  it("返却の届いた時刻で、フェーズを済ませたワークプランの記録を登録する", () => {
    const planned = applySessionEvent(
      applySessionEvent(INITIAL_SESSION_STATE, request, 1_000),
      plan(1, RANGE),
      2_000,
    )

    const state = applySessionEvent(planned, returned(done(1)), 9_000)

    expect(state.records.at(-1)).toMatchObject({
      kind: "work-plan",
      current: 2,
      phaseSummary: "架空の要約。",
      delegatedRange: RANGE,
      time: { kind: "stamped", at: 9_000 },
    })
  })

  it("メインが work_plan を呼ばなくても返却ごとに進み、同じ返却をもう一度受けても記録を足さない", () => {
    const state = [plan(1, RANGE), returned(done(1)), returned(done(1)), returned(done(2))].reduce(
      (view, event) => applySessionEvent(view, event, 0),
      applySessionEvent(INITIAL_SESSION_STATE, request, 0),
    )

    expect(state.records.filter((record) => record.kind === "work-plan")).toHaveLength(3)
    expect(currentWorkPlan(state.records)).toMatchObject({ current: 3 })
  })

  it.each([
    ["一足飛び", done(2)],
    [
      "止めた",
      {
        kind: "stopped",
        position: { kind: "numbered", phase: 1, count: 2 },
        summary: "架空",
      } satisfies DelegateReturn,
    ],
  ])("%s は帯を動かさない", (_, handback) => {
    const planned = [request, plan(1, RANGE)].reduce(
      (view, event) => applySessionEvent(view, event, 0),
      INITIAL_SESSION_STATE,
    )

    expect(applySessionEvent(planned, returned(handback), 5_000)).toEqual(planned)
  })

  it("範囲の無いワークプランと、ワークプランの無い依頼では動かさない", () => {
    const noRange = apply(request, plan(1, { kind: "none" }))

    expect(applySessionEvent(noRange, returned(done(1)), 5_000)).toEqual(noRange)
    expect(applySessionEvent(apply(request), returned(done(1)), 5_000)).toEqual(apply(request))
  })

  it("前の依頼のワークプランは進めない", () => {
    const state = apply(request, plan(1, RANGE), request)

    expect(applySessionEvent(state, returned(done(1)), 5_000)).toEqual(state)
  })
})

describe("applySessionEvent（ワークフロースクリプトの写しで進むワークプラン）", () => {
  const request = requestEvent()
  const plan = workPlanEvent({
    phases: ["架空の計画", "架空の実装", "架空のレビュー"],
    phaseIds: ["plan", "impl-1", "accept"],
  })
  const progress = (phaseTitle: string): SessionEvent => ({
    kind: "workflow-progress",
    progress: {
      taskId: checkedTaskId("wf-1"),
      phases: [],
      agents: [{ index: 0, agentId: "agent-1", state: "start", phaseTitle }],
    },
  })

  it("写しの agent が後ろのフェーズに入ると、届いた時刻で今のフェーズを進めた記録を登録し、同じ写しでは登録し直さない", () => {
    const planned = applySessionEvent(
      applySessionEvent(INITIAL_SESSION_STATE, request, 1_000),
      plan,
      2_000,
    )
    const state = applySessionEvent(planned, progress("accept"), 9_000)

    expect(state.records.at(-1)).toMatchObject({
      kind: "work-plan",
      current: 2,
      time: { kind: "stamped", at: 9_000 },
    })
    expect(applySessionEvent(state, progress("accept"), 9_500).records).toEqual(state.records)
  })
})

describe("applySessionEvent（report のフェーズの閉じ方とワークプラン）", () => {
  const request = requestEvent()
  const PHASES = ["架空のフェーズA", "架空のフェーズB", "架空のフェーズC"]
  const mainPlan = (current: number): SessionEvent =>
    workPlanEvent({
      phases: PHASES,
      current,
      phaseSummary: current > 0 && current < PHASES.length ? "架空のまとめ。" : "",
    })
  const reportOf = (workPlanClosing: WorkPlanClosing): SessionEvent =>
    reportEvent({ toolUseId: "toolu_r1", workPlanClosing })
  const currentPlan = (state: SessionState) => currentWorkPlan(state.records)

  it("最後のフェーズで finished の report を受けると、帯が全部済みになる", () => {
    const state = apply(request, mainPlan(2), reportOf("finished"))

    expect(currentPlan(state)).toEqual({
      kind: "planned",
      phases: PHASES,
      current: PHASES.length,
      finishedInGroup: [],
      phaseSummary: "",
      delegatedRange: { kind: "none" },
      skippedPhases: [],
      awaitingSummary: { kind: "none" },
      phaseIds: [],
    })
    expect(state.records.at(-1)?.kind).toBe("report")
  })

  it("残りが2つ以上で finished の report を受けると、帯が全部済みになり、残りが飛ばしたフェーズに入る", () => {
    const state = apply(request, mainPlan(0), reportOf("finished"))

    expect(currentPlan(state)).toMatchObject({
      current: PHASES.length,
      skippedPhases: PHASES,
    })
  })

  it("残りが1つの finished の report は飛ばした印を付けない", () => {
    const state = apply(request, mainPlan(2), reportOf("finished"))

    expect(currentPlan(state)).toMatchObject({ skippedPhases: [] })
  })

  it("stopped の report では、帯は今のフェーズのまま残る", () => {
    const state = apply(request, mainPlan(2), reportOf("stopped"))

    expect(currentPlan(state)).toMatchObject({ current: 2 })
  })

  it("ワークプランの無い依頼と、前の依頼のワークプランには何も登録しない", () => {
    const none = apply(request, reportOf("finished"))
    const previous = apply(request, mainPlan(2), request, reportOf("finished"))

    expect(none.records.filter((record) => record.kind === "work-plan")).toEqual([])
    expect(previous.records.filter((record) => record.kind === "work-plan")).toHaveLength(1)
  })
})

describe("applySessionEvent（ワークプランとレポートの時刻）", () => {
  const request = requestEvent()
  const mainPlan = (current: number): SessionEvent =>
    workPlanEvent({
      phases: ["架空の計画", "架空の実装", "架空のレビュー"],
      current,
      phaseSummary: current > 0 && current < 3 ? "架空のまとめ。" : "",
    })
  const report: SessionEvent = reportEvent({ toolUseId: "toolu_r1" })
  const applyAt = (...stamped: readonly (readonly [SessionEvent, number])[]): SessionState =>
    stamped.reduce(
      (state, [event, at]) => applySessionEvent(state, event, at),
      INITIAL_SESSION_STATE,
    )
  const timesOf = (state: SessionState) =>
    state.records.flatMap((record) =>
      record.kind === "work-plan" || record.kind === "report" ? [record.time] : [],
    )

  it("work-plan・report の記録は、届いた時刻を持つ", () => {
    const state = applyAt([request, 0], [mainPlan(0), 1000], [mainPlan(1), 2000], [report, 3000])

    expect(timesOf(state)).toEqual([
      { kind: "stamped", at: 1000 },
      { kind: "stamped", at: 2000 },
      { kind: "stamped", at: 3000 },
    ])
  })

  it("復元したワークプランとレポートは、読めた時刻の recovered になり、読めなければ restored になる", () => {
    const events = [request, mainPlan(0), report]
    const withTime = applyRestoredEvents(
      INITIAL_SESSION_STATE,
      events.map((event, index) => ({ event, time: { kind: "known", at: index * 1000 } })),
      9000,
    )
    const withoutTime = applyRestoredEvents(
      INITIAL_SESSION_STATE,
      events.map((event) => ({ event, time: { kind: "unknown" } })),
      9000,
    )

    expect(timesOf(withTime)).toEqual([
      { kind: "recovered", at: 1000 },
      { kind: "recovered", at: 2000 },
    ])
    expect(timesOf(withoutTime)).toEqual([{ kind: "restored" }, { kind: "restored" }])
  })
})
