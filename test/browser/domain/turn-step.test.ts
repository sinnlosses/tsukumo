import { describe, expect, it } from "vitest"

import { currentTurnSteps, type TurnStep } from "../../../src/browser/domain/turn-step.ts"
import type { Lane } from "../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { toolDuration } from "../../../src/shared/session/tool-record.ts"
import {
  advanceWorkPlanTrail,
  EMPTY_WORK_PLAN_TRAIL,
  type WorkPlanTrail,
} from "../../../src/shared/session/work-plan-trail.ts"
import { LANE_PLAN, laneOf } from "../../fixture/lane.ts"
import { longSessionSteps, suffixesOf } from "../../fixture/long-session.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import {
  asideRecord,
  finishedToolStatus,
  requestRecord,
  speechRecord,
  toolRecord,
  workPlanRecord,
} from "../../fixture/session-record.ts"

const NO_RANGE = { kind: "none" } as const

/** `{ kind: "turn" }` の前提で `steps` を取り出す（前提が崩れたら分かるように投げる）。 */
function turnSteps(list: ReturnType<typeof currentTurnSteps>): readonly TurnStep[] {
  if (list.kind !== "turn") {
    throw new Error(`依頼が無い（"no-request"）: ${list.kind}`)
  }
  return list.steps
}

/** `turnSteps` の先頭の手順（無ければ分かるように投げる）。 */
function firstStep(list: ReturnType<typeof currentTurnSteps>): TurnStep {
  const step = turnSteps(list)[0]
  if (step === undefined) {
    throw new Error("手順が1つも無い")
  }
  return step
}

describe("currentTurnSteps（依頼の手順を最後の依頼から導く）", () => {
  it("依頼が一度も無ければ no-request を返す（「まだ依頼が無い」）", () => {
    expect(currentTurnSteps([], false)).toEqual({ kind: "no-request" })
    expect(currentTurnSteps([speechRecord()], false)).toEqual({ kind: "no-request" })
  })

  it("依頼はあるがツールを使っていなければ steps が空配列（no-request とは区別する）", () => {
    expect(currentTurnSteps([requestRecord()], false)).toEqual({
      kind: "turn",
      steps: [],
      plan: { kind: "none" },
      trail: EMPTY_WORK_PLAN_TRAIL,
      lanes: [],
      carriedLanes: [],
    })
  })

  it("最後の依頼より後のツールだけを拾う（前の依頼のツールは含めない）", () => {
    const list = currentTurnSteps(
      [
        requestRecord({ turnId: 0 }),
        toolRecord({ toolUseId: "toolu_old", status: finishedToolStatus() }),
        requestRecord({ turnId: 1 }),
        toolRecord({ toolUseId: "toolu_new" }),
      ],
      false,
    )

    expect(turnSteps(list).map((step) => step.toolUseId)).toEqual(["toolu_new"])
  })

  it("済み・失敗・実行中を status で分ける", () => {
    const list = currentTurnSteps(
      [
        requestRecord(),
        toolRecord({ toolUseId: "toolu_done", status: finishedToolStatus() }),
        toolRecord({
          toolUseId: "toolu_failed",
          status: finishedToolStatus({
            result: { kind: "failed", output: { head: "架空のエラー出力", omittedLength: 0 } },
          }),
        }),
        toolRecord({ toolUseId: "toolu_running", status: { kind: "running" } }),
      ],
      false,
    )

    const stamped = { kind: "stamped", at: 0 } as const

    expect(turnSteps(list)).toEqual([
      {
        toolUseId: "toolu_done",
        name: "Bash",
        input: { command: "架空のコマンド" },
        nested: false,
        startedAt: stamped,
        status: { kind: "done", finishedAt: stamped },
        backgroundEnd: { kind: "foreground" },
        phase: { kind: "none" },
      },
      {
        toolUseId: "toolu_failed",
        name: "Bash",
        input: { command: "架空のコマンド" },
        nested: false,
        startedAt: stamped,
        status: {
          kind: "failed",
          output: { head: "架空のエラー出力", omittedLength: 0 },
          finishedAt: stamped,
        },
        backgroundEnd: { kind: "foreground" },
        phase: { kind: "none" },
      },
      {
        toolUseId: "toolu_running",
        name: "Bash",
        input: { command: "架空のコマンド" },
        nested: false,
        startedAt: stamped,
        status: { kind: "running" },
        backgroundEnd: { kind: "foreground" },
        phase: { kind: "none" },
      },
    ])
  })

  it("サブエージェントの中（nested）はそのまま持つ", () => {
    const list = currentTurnSteps(
      [requestRecord(), toolRecord({ toolUseId: "toolu_1", nested: true })],
      false,
    )

    expect(turnSteps(list)[0]?.nested).toBe(true)
  })

  it("session-ended のあとは実行中の手順を一覧から落とす", () => {
    const list = currentTurnSteps(
      [
        requestRecord(),
        toolRecord({ toolUseId: "toolu_done", status: finishedToolStatus() }),
        toolRecord({ toolUseId: "toolu_running", status: { kind: "running" } }),
      ],
      true,
    )

    expect(turnSteps(list).map((step) => step.toolUseId)).toEqual(["toolu_done"])
  })
})

describe("toolDuration（所要時間。tool-started / tool-finished の at から機械で測る）", () => {
  const KNOWN_3_5S = { kind: "known", milliseconds: 3_500 } as const
  const UNKNOWN_DURATION = { kind: "unknown" } as const

  it.each([
    [
      "開始・終了の両方が stamped なら known",
      {
        startedAt: { kind: "stamped", at: 1_000 },
        status: finishedToolStatus({ finishedAt: { kind: "stamped", at: 4_500 } }),
      },
      KNOWN_3_5S,
    ],
    [
      "transcript から時刻を戻した手順（recovered）は元の時刻の差になる",
      {
        startedAt: { kind: "recovered", at: 1_000 },
        status: finishedToolStatus({ finishedAt: { kind: "recovered", at: 4_500 } }),
      },
      KNOWN_3_5S,
    ],
    [
      "開始だけが restored でも unknown",
      {
        startedAt: { kind: "restored" },
        status: finishedToolStatus({ finishedAt: { kind: "stamped", at: 4_500 } }),
      },
      UNKNOWN_DURATION,
    ],
    ["実行中は unknown", { status: { kind: "running" } }, UNKNOWN_DURATION],
    [
      "復元した手順（開始・終了が restored）は unknown（replay の速さを所要時間に見せない）",
      {
        startedAt: { kind: "restored" },
        status: finishedToolStatus({ finishedAt: { kind: "restored" } }),
      },
      UNKNOWN_DURATION,
    ],
  ] as const)("%s", (_, overrides, expected) => {
    const list = currentTurnSteps([requestRecord(), toolRecord(overrides)], false)

    expect(toolDuration(firstStep(list))).toEqual(expected)
  })

  it("バックグラウンドで走らせた Bash は、済みでも知らせを待つあいだは unknown、届いたら開始から知らせまで", () => {
    const backgroundBash = (backgroundEnd: TurnStep["backgroundEnd"]) =>
      toolRecord({
        startedAt: { kind: "stamped", at: 1_000 },
        status: finishedToolStatus({ finishedAt: { kind: "stamped", at: 1_300 } }),
        backgroundEnd,
      })
    const list = currentTurnSteps(
      [
        requestRecord(),
        backgroundBash({ kind: "awaiting" }),
        backgroundBash({ kind: "notified", at: { kind: "stamped", at: 61_000 } }),
      ],
      false,
    )

    expect(turnSteps(list).map((step) => toolDuration(step))).toEqual([
      { kind: "unknown" },
      { kind: "known", milliseconds: 60_000 },
    ])
  })
})

describe("currentTurnSteps（report ツール）", () => {
  it("report の呼び出しは依頼の手順に出ない（speak と同じく tool-started にならない）", () => {
    const events: readonly SessionEvent[] = [requestEvent(), reportEvent({ toolUseId: "toolu_r1" })]
    const state = events.reduce(
      (current, event) => applySessionEvent(current, event, 0),
      INITIAL_SESSION_STATE,
    )

    expect(currentTurnSteps(state.records, false)).toEqual({
      kind: "turn",
      steps: [],
      plan: { kind: "none" },
      trail: { ...EMPTY_WORK_PLAN_TRAIL, closedAt: { kind: "stamped", at: 0 } },
      lanes: [],
      carriedLanes: [],
    })
  })
})

describe("currentTurnSteps（ワークプラン）", () => {
  it("手順はそれより前で最後のワークプランの今のフェーズを持ち、plan はその依頼で最後のワークプラン", () => {
    const list = currentTurnSteps(
      [
        requestRecord(),
        toolRecord({ toolUseId: "toolu_before" }),
        workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 0 }),
        toolRecord({ toolUseId: "toolu_a" }),
        workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 1 }),
        toolRecord({ toolUseId: "toolu_b" }),
        workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 2 }),
        toolRecord({ toolUseId: "toolu_after" }),
      ],
      false,
    )

    expect(turnSteps(list).map((step) => step.phase)).toEqual([
      { kind: "none" },
      { kind: "phase", indexes: [0], count: 2, name: "架空のフェーズA", range: { kind: "none" } },
      { kind: "phase", indexes: [1], count: 2, name: "架空のフェーズB", range: { kind: "none" } },
      { kind: "none" },
    ])
    expect(list).toMatchObject({
      plan: { kind: "planned", phases: ["架空のフェーズA", "架空のフェーズB"], current: 2 },
    })
  })

  it("フェーズが戻る・フェーズの並びが組み替わるワークプランでも、手順は始まったときのワークプランのフェーズを持つ", () => {
    const list = currentTurnSteps(
      [
        requestRecord(),
        workPlanRecord({
          phases: ["架空のフェーズA", "架空のフェーズB"],
          current: 1,
          phaseSummary: "まとめ",
        }),
        toolRecord({ toolUseId: "toolu_1", status: finishedToolStatus() }),
        workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 0 }),
        toolRecord({ toolUseId: "toolu_2", status: finishedToolStatus() }),
        workPlanRecord({
          phases: ["架空のフェーズX", "架空のフェーズY", "架空のフェーズZ"],
          current: 2,
        }),
        toolRecord({ toolUseId: "toolu_running" }),
        toolRecord({ toolUseId: "toolu_3", status: finishedToolStatus() }),
      ],
      true,
    )

    expect(turnSteps(list).map((step) => [step.toolUseId, step.phase])).toEqual([
      [
        "toolu_1",
        { kind: "phase", indexes: [1], count: 2, name: "架空のフェーズB", range: NO_RANGE },
      ],
      [
        "toolu_2",
        { kind: "phase", indexes: [0], count: 2, name: "架空のフェーズA", range: NO_RANGE },
      ],
      [
        "toolu_3",
        { kind: "phase", indexes: [2], count: 3, name: "架空のフェーズZ", range: NO_RANGE },
      ],
    ])
    expect(list).toMatchObject({
      plan: { phases: ["架空のフェーズX", "架空のフェーズY", "架空のフェーズZ"] },
    })
  })

  it("前の依頼のワークプランは手順のフェーズに持ち越さず、フェーズの所要の並びでは次の記録を待つ", () => {
    const previous = workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 1 })
    const list = currentTurnSteps(
      [
        requestRecord({ turnId: 0 }),
        previous,
        requestRecord({ turnId: 1 }),
        toolRecord({ toolUseId: "toolu_new" }),
      ],
      false,
    )

    expect(list).toMatchObject({
      plan: { kind: "none" },
      trail: { carried: [], plans: [], awaiting: [{ plans: [previous] }] },
    })
    expect(turnSteps(list)[0]?.phase).toEqual({ kind: "none" })
  })

  it("trail はその依頼の work-plan の記録を登録された順に持ち、フェーズの並びが同じ前の依頼の記録を引き継ぐ", () => {
    const previous = workPlanRecord({ current: 1 })
    const first = workPlanRecord({ current: 0 })
    const second = workPlanRecord({ current: 1, phaseSummary: "まとめ" })
    const list = currentTurnSteps(
      [
        requestRecord({ turnId: 0 }),
        previous,
        requestRecord({ turnId: 1 }),
        first,
        toolRecord({ toolUseId: "toolu_a" }),
        second,
      ],
      false,
    )

    expect(list).toMatchObject({
      trail: { carried: [{ plans: [previous] }], plans: [first, second] },
    })
  })

  it("補足メッセージを挟んでも、ワークプランと手順は親の依頼のまま続く", () => {
    const list = currentTurnSteps(
      [
        requestRecord(),
        workPlanRecord({
          phases: ["架空のフェーズA", "架空のフェーズB"],
          current: 1,
          phaseSummary: "まとめ",
        }),
        toolRecord({ toolUseId: "toolu_delegate" }),
        asideRecord(),
        speechRecord({ answersAside: true }),
        toolRecord({ toolUseId: "toolu_after_aside" }),
      ],
      false,
    )

    expect(turnSteps(list).map((step) => step.toolUseId)).toEqual([
      "toolu_delegate",
      "toolu_after_aside",
    ])
    expect(list).toMatchObject({ plan: { kind: "planned", current: 1 } })
  })
})

describe("currentTurnSteps（レーン）", () => {
  const laneA = laneOf("T-a", "wf-a")
  const laneB = laneOf("T-b", "wf-b")
  const returned = (lane: Lane, step: string): SessionEvent => ({
    kind: "lane-returned",
    lane,
    handback: { kind: "phase-done", position: { kind: "step", step }, summary: "架空のまとめ。" },
  })

  it("レーンは開始の順に並び、所要はそのレーンの記録だけで計る（メインと前の依頼の記録を混ぜない）", () => {
    const timed: readonly (readonly [SessionEvent, number])[] = [
      [requestEvent(), 0],
      [{ kind: "lane-started", lane: laneA, plan: LANE_PLAN }, 0],
      [requestEvent(), 1_000],
      [{ kind: "work-plan", ...LANE_PLAN, current: 1 }, 1_000],
      [{ kind: "lane-started", lane: laneB, plan: LANE_PLAN }, 2_000],
      [{ kind: "lane-started", lane: laneA, plan: LANE_PLAN }, 3_000],
      [returned(laneA, "impl-1"), 63_000],
    ]
    const state = timed.reduce(
      (current, [event, at]) => applySessionEvent(current, event, at),
      INITIAL_SESSION_STATE,
    )
    const list = currentTurnSteps(state.records, false)
    const lanes = list.kind === "turn" ? list.lanes : []

    expect(lanes.map((lane) => [lane.lane.taskId, lane.plan.current])).toEqual([
      ["T-b", 1],
      ["T-a", 2],
    ])
    expect(lanes.map((lane) => lane.trail.plans.map((plan) => plan.time))).toEqual([
      [{ kind: "stamped", at: 2_000 }],
      [
        { kind: "stamped", at: 3_000 },
        { kind: "stamped", at: 63_000 },
      ],
    ])
    expect(lanes.map((lane) => lane.trail.carried)).toEqual([[], []])
  })
})

describe("currentTurnSteps（伸び・落ち・差し替わる記録）", () => {
  it("記録を1件ずつ畳むたびに、先頭の違う並びでも、trail は全部の記録を先頭から畳んだものと等しい", () => {
    for (const { after } of longSessionSteps()) {
      for (const records of suffixesOf(after)) {
        const list = currentTurnSteps(records, false)
        if (list.kind === "turn") {
          expect(list.trail).toEqual(
            records.reduce<WorkPlanTrail>(
              (trail, record) => advanceWorkPlanTrail(trail, record),
              EMPTY_WORK_PLAN_TRAIL,
            ),
          )
        }
      }
    }
  })
})
