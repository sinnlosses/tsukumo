import { describe, expect, it } from "vitest"

import { laneRowOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-row.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"

function viewOf(status: LaneStatus): LaneView {
  return {
    lane: laneOf("T-b", "wf-b"),
    plan: { kind: "planned", ...LANE_PLAN, current: 2 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status,
  }
}

describe("laneRowOf", () => {
  it.each([
    ["running", "架空の受け入れ", "3/4"],
    ["stopped", "架空の受け入れで止めた", "3/4"],
    ["merged", "マージ済み", ""],
  ] as const)("%s のレーンは「%s」と位置「%s」を言う", (status, phaseName, position) => {
    expect(laneRowOf(viewOf(status))).toMatchObject({ phaseName, position })
  })

  it("区間は計画のフェーズの数だけあり、今のフェーズが current で、済んだレーンは全部 done", () => {
    const statesOf = (status: LaneStatus) =>
      laneRowOf(viewOf(status)).segments.map((segment) => segment.state)

    expect(statesOf("running")).toEqual(["done", "done", "current", "upcoming"])
    expect(statesOf("merged")).toEqual(["done", "done", "done", "done"])
  })
})
