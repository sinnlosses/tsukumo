import { describe, expect, it } from "vitest"

import type { TurnResult } from "../../../src/shared/session/conversation-moment.ts"
import type { SessionRecord } from "../../../src/shared/session/session-record.ts"
import type { TurnProgress } from "../../../src/shared/session/turn-progress.ts"
import { currentWorkPlan } from "../../../src/shared/session/work-plan-fold.ts"
import { currentWorkPlanTrail } from "../../../src/shared/session/work-plan-trail.ts"
import {
  type WorkStripOverviewSource,
  type WorkStripView,
  workStripOverviewOf,
} from "../../../src/shared/session/work-strip-overview.ts"
import { requestRecord, workPlanRecord } from "../../fixture/session-record.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"

const RUNNING = { kind: "running", startedAt: 1_000 } as const satisfies TurnProgress

const ENDED = {
  kind: "finished",
  startedAt: 1_000,
  finishedAt: 5_000,
  ending: { kind: "ended" },
} as const satisfies TurnProgress

const WIDE = { working: true, narrow: false } as const satisfies WorkStripView

function sourceOf(
  records: readonly SessionRecord[],
  overrides: Partial<WorkStripOverviewSource> = {},
): WorkStripOverviewSource {
  return {
    records,
    pending: [],
    backgroundTasks: [],
    turn: RUNNING,
    newestResult: "working",
    ...overrides,
  }
}

function planAt(current: number, seconds: number): SessionRecord {
  return workPlanRecord({
    phases: ["架空のA", "架空のB", "架空のC"],
    current,
    time: { kind: "stamped", at: seconds * 1000 },
  })
}

describe("workStripOverviewOf の出さない場面", () => {
  it("依頼の記録が無ければ出さない", () => {
    expect(workStripOverviewOf(sourceOf([]), WIDE, 0)).toEqual({ kind: "hidden" })
  })

  it("閉じたのに本文もワークプランも無いやり取りは出さない", () => {
    const overview = workStripOverviewOf(
      sourceOf([requestRecord()], { turn: ENDED, newestResult: "no-report" }),
      { working: false, narrow: false },
      9_000,
    )

    expect(overview).toEqual({ kind: "hidden" })
  })
})

describe("workStripOverviewOf のメインとレーン", () => {
  it("メインのワークプランは見出し・位置・経過の起点を概況にする", () => {
    const overview = workStripOverviewOf(sourceOf([requestRecord(), planAt(1, 10)]), WIDE, 20_000)

    expect(overview).toMatchObject({
      kind: "shown",
      result: "working",
      status: { heading: "架空のB" },
      position: { kind: "shown", text: "2/3" },
      elapsed: { word: "経過", origin: { kind: "counting", startedAt: 1_000 } },
    })
  })

  it("出しているレーンのワークプランと決着を見出しに使い、済んだレーンは目安を出さない", () => {
    const records = [requestRecord(), planAt(0, 0)]
    const overview = workStripOverviewOf(
      sourceOf(records),
      {
        ...WIDE,
        lane: {
          plan: currentWorkPlan(records),
          trail: currentWorkPlanTrail(records),
          settle: { kind: "merged" },
        },
      },
      20_000,
    )

    expect(overview).toMatchObject({
      kind: "shown",
      status: { heading: "マージ済み" },
      estimate: { kind: "none" },
    })
  })
})

describe("workStripOverviewOf の閉じたあと", () => {
  it("閉じたターンは結果をそのまま出し、目安を出さず、経過は終えた時刻で固定する", () => {
    const overview = workStripOverviewOf(
      sourceOf([requestRecord(), planAt(1, 10)], { turn: ENDED, newestResult: "done" }),
      { working: false, narrow: false },
      99_000,
    )

    expect(overview).toMatchObject({
      kind: "shown",
      result: "done",
      estimate: { kind: "none" },
      elapsed: {
        word: "所要",
        origin: { kind: "settled", startedAt: 1_000, settledAt: 5_000 },
      },
    })
  })
})

describe("workStripOverviewOf の閉じたあとの続きのターン", () => {
  it("続きのターンは working でなければ、済んだ区間があっても目安を出さない", () => {
    const overview = workStripOverviewOf(
      sourceOf([requestRecord(), planAt(0, 0), planAt(1, 60)], {
        turn: RUNNING,
        newestResult: "working",
      }),
      { working: false, narrow: false },
      90_000,
    )

    expect(overview).toMatchObject({
      kind: "shown",
      result: "working",
      estimate: { kind: "none" },
    })
  })

  const CLOSED_VIEW = { working: false, narrow: false } as const satisfies WorkStripView
  const RECORDS = [requestRecord(), planAt(0, 0), planAt(1, 60)]
  const BACKGROUND_TASKS = [
    { taskId: checkedTaskId("t1"), kind: "shell", description: "架空のバックグラウンド" },
  ] as const
  const PENDING_PERMISSION = [
    { kind: "permission", id: "p1", toolName: "Bash", input: {}, askedAt: 70_000 },
  ] as const
  const LANE = {
    plan: currentWorkPlan(RECORDS),
    trail: currentWorkPlanTrail(RECORDS),
    settle: { kind: "open" },
  } as const satisfies WorkStripView["lane"]

  it.each<[string, Partial<WorkStripOverviewSource>, WorkStripView, string]>([
    ["ターンが動いている", { turn: RUNNING }, CLOSED_VIEW, "current"],
    [
      "バックグラウンドタスクだけが残る",
      { turn: ENDED, backgroundTasks: BACKGROUND_TASKS },
      CLOSED_VIEW,
      "current",
    ],
    [
      "答え待ちが来ている",
      { newestResult: "awaiting-answer", pending: PENDING_PERMISSION },
      CLOSED_VIEW,
      "asking",
    ],
    ["レーンを出している", { turn: RUNNING }, { ...CLOSED_VIEW, lane: LANE }, "current"],
  ])("%sあいだは、今のフェーズの区間を今にして位置を出す", (_label, overrides, view, state) => {
    const overview = workStripOverviewOf(sourceOf(RECORDS, overrides), view, 90_000)

    expect(overview).toMatchObject({
      kind: "shown",
      segments: [{ state: "done" }, { state }, { state: "upcoming" }],
      position: { kind: "shown", text: "2/3" },
    })
  })

  it.each<TurnResult>(["done", "awaiting-answer", "stopped", "failed"])(
    "閉じた結果が %s なら、全部の区間を済みにして位置を出さない",
    (newestResult) => {
      const overview = workStripOverviewOf(
        sourceOf(RECORDS, { turn: ENDED, newestResult }),
        CLOSED_VIEW,
        90_000,
      )

      expect(overview).toMatchObject({
        kind: "shown",
        segments: [{ state: "done" }, { state: "done" }, { state: "done" }],
        position: { kind: "none" },
      })
    },
  )
})

describe("workStripOverviewOf の目安の残り", () => {
  const records = [requestRecord(), planAt(0, 0), planAt(1, 60)]

  it("広い画面で済んだ区間があれば、時計から分の幅を組む", () => {
    expect(workStripOverviewOf(sourceOf(records), WIDE, 90_000)).toMatchObject({
      estimate: { kind: "shown", low: 2, high: 3 },
    })
  })

  it("狭い画面では伏せる", () => {
    expect(
      workStripOverviewOf(sourceOf(records), { working: true, narrow: true }, 90_000),
    ).toMatchObject({ estimate: { kind: "none" } })
  })
})

describe("workStripOverviewOf の経過の起点", () => {
  it.each<[string, Partial<WorkStripOverviewSource>, object]>([
    ["数えているあいだ", { turn: RUNNING }, { kind: "counting", startedAt: 1_000 }],
    [
      "終わってバックグラウンドタスクが残るあいだ",
      {
        turn: ENDED,
        backgroundTasks: [
          { taskId: checkedTaskId("t1"), kind: "shell", description: "架空のバックグラウンド" },
        ],
      },
      { kind: "counting", startedAt: 1_000 },
    ],
    [
      "数え終えたあと",
      { turn: ENDED, newestResult: "done" },
      { kind: "settled", startedAt: 1_000, settledAt: 5_000 },
    ],
  ])("%s", (_label, overrides, origin) => {
    const overview = workStripOverviewOf(
      sourceOf([requestRecord(), planAt(0, 0)], overrides),
      WIDE,
      9_000,
    )

    expect(overview).toMatchObject({ kind: "shown", elapsed: { origin } })
  })
})
