import { describe, expect, it } from "vitest"

import { lanePickModelOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-pick-option.ts"
import {
  laneSectionOriginOf,
  laneSectionsOf,
  MAIN_ROW_ID,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-section.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import {
  mainRowShownOf,
  shownLaneOf,
} from "../../../../../../../../src/browser/components/page/conversation/domain/shown-lane.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import type { LaneOrigin } from "../../../../../../../../src/shared/session/session-record.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../../../../../../src/shared/session/work-plan.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"

function originOf(turnId: number, at: number): LaneOrigin {
  return { turnId, at: { kind: "stamped", at } }
}

function viewOf(taskId: string, status: LaneStatus, origin?: LaneOrigin): LaneView {
  return {
    lane: laneOf(taskId, `wf-${taskId}`),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: `架空の題 ${taskId}`,
    status,
    ...(origin === undefined ? {} : { origin }),
  }
}

const MAIN: LatestWorkPlan = { kind: "planned", ...LANE_PLAN, current: 1 }

const NO_TITLE = (): string => ""

describe("laneSectionsOf", () => {
  it("今の依頼の区分が先で、前の依頼のレーンは新しい依頼から古い依頼の順に起点ごとに分かれる", () => {
    const views = [
      viewOf("T-old", "running", originOf(2, 1000)),
      viewOf("T-new", "awaiting-merge", originOf(5, 5000)),
      viewOf("T-own", "running"),
      viewOf("T-old2", "running", originOf(2, 1000)),
    ]

    const sections = laneSectionsOf(views, { mainRow: false, originTitleOf: NO_TITLE })

    expect(
      sections.map((section) => [
        section.head.kind,
        section.entries.map((entry) => (entry.kind === "lane" ? entry.view.lane.taskId : "main")),
      ]),
    ).toEqual([
      ["own", ["T-own"]],
      ["carried", ["T-new"]],
      ["carried", ["T-old", "T-old2"]],
    ])
  })

  it("「メイン」の行は今の依頼の区分の頭に置き、行が1つも無い今の依頼の区分は出さない", () => {
    const carried = viewOf("T-a", "running", originOf(1, 1000))

    expect(
      laneSectionsOf([carried], { mainRow: true, originTitleOf: NO_TITLE })[0]?.entries,
    ).toEqual([{ kind: "main" }])
    expect(
      laneSectionsOf([carried], { mainRow: false, originTitleOf: NO_TITLE }).map(
        (section) => section.head.kind,
      ),
    ).toEqual(["carried"])
  })

  it("起点の依頼の題を引けなければ時刻だけを見出しに添える", () => {
    const [section] = laneSectionsOf([viewOf("T-a", "running", originOf(1, 1000))], {
      mainRow: false,
      originTitleOf: (turnId) => (turnId === 1 ? "架空の依頼" : ""),
    })
    const [bare] = laneSectionsOf([viewOf("T-a", "running", originOf(1, 1000))], {
      mainRow: false,
      originTitleOf: NO_TITLE,
    })

    expect(section === undefined ? "" : laneSectionOriginOf(section.head)).toMatch(
      /^架空の依頼 · \d\d:\d\d$/,
    )
    expect(bare === undefined ? "" : laneSectionOriginOf(bare.head)).toMatch(/^\d\d:\d\d$/)
  })
})

describe("「メイン」の行を足したピルのタブと一覧", () => {
  const views = [
    viewOf("T-a", "running", originOf(1, 1000)),
    viewOf("T-b", "awaiting-merge", originOf(1, 1000)),
  ]

  it("今の依頼にレーンが無ければ「メイン」の行を出し、何も選んでいなければ「メイン」に追随する", () => {
    expect(mainRowShownOf(views, MAIN)).toBe(true)
    expect(mainRowShownOf([viewOf("T-own", "running"), ...views], MAIN)).toBe(false)
    expect(mainRowShownOf(views, { kind: "none" })).toBe(false)

    const lane = shownLaneOf(views, { kind: "follow" }, 1, [], true)
    const model = lanePickModelOf(lane, {
      mainRow: { main: MAIN, title: "架空の依頼" },
      originTitleOf: NO_TITLE,
    })

    expect(lane.kind).toBe("main")
    expect(
      model.kind === "lanes" ? model.tabs.find((tab) => tab.selected)?.taskId : undefined,
    ).toBe(MAIN_ROW_ID)
    expect(model.kind === "lanes" ? model.options.map((option) => option.taskId) : []).toEqual([
      MAIN_ROW_ID,
      "T-a",
      "T-b",
    ])
  })

  it("レーンを選んでも「メイン」のタブは先頭に残る", () => {
    const lane = shownLaneOf(
      views,
      {
        kind: "picked",
        exchange: 1,
        taskId: views[0]?.lane.taskId ?? MAIN_ROW_ID,
        run: views[0]?.lane.run ?? laneOf("x", "y").run,
        settledWhenPicked: false,
      },
      1,
      [],
      true,
    )
    const model = lanePickModelOf(lane, {
      mainRow: { main: MAIN, title: "架空の依頼" },
      originTitleOf: NO_TITLE,
    })

    expect(lane.kind).toBe("lane")
    expect(
      model.kind === "lanes" ? model.tabs.map((tab) => [tab.taskId, tab.selected]) : undefined,
    ).toEqual([
      [MAIN_ROW_ID, false],
      ["T-a", true],
      ["T-b", false],
    ])
  })
})
