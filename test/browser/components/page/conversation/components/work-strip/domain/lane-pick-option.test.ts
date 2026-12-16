import { describe, expect, it } from "vitest"

import { lanePickModelOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-pick-option.ts"
import { shownLaneOf } from "../../../../../../../../src/browser/components/page/conversation/domain/shown-lane.ts"
import type { LaneView } from "../../../../../../../../src/browser/domain/lane-view.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import { checkedLaneTaskId, LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"

function viewOf(taskId: string, status: LaneStatus, current = 1): LaneView {
  return {
    lane: laneOf(taskId, `wf-${taskId}`),
    plan: { kind: "planned", ...LANE_PLAN, current },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: `架空の題 ${taskId}`,
    status,
  }
}

function modelWith(...views: readonly LaneView[]) {
  const lane = shownLaneOf(
    views,
    {
      kind: "picked",
      exchange: 1,
      taskId: checkedLaneTaskId("T-z"),
      run: laneOf("T-z", "wf-T-z").run,
      settledWhenPicked: false,
    },
    1,
    [],
  )
  return lanePickModelOf(lane, [], 0)
}

describe("lanePickModelOf のほかのレーンの印", () => {
  it("開始の順に、動いているは割合つきの横棒・済んだはチェック・止めたは四角になる", () => {
    const model = modelWith(
      viewOf("T-a", "running", 1),
      viewOf("T-b", "stopped"),
      viewOf("T-c", "merged"),
      viewOf("T-d", "awaiting-merge", 2),
      viewOf("T-z", "running"),
    )

    expect(model.kind === "lanes" ? model.others?.marks : undefined).toEqual([
      { kind: "bar", taskId: "T-a", fill: 0.25 },
      { kind: "square", taskId: "T-b" },
      { kind: "check", taskId: "T-c" },
      { kind: "bar", taskId: "T-d", fill: 0.5 },
    ])
  })

  it("読み上げの文は状態ごとの数を言い、数が0の状態は言わない", () => {
    const model = modelWith(
      viewOf("T-a", "running"),
      viewOf("T-b", "stopped"),
      viewOf("T-c", "merged"),
      viewOf("T-d", "running"),
      viewOf("T-z", "running"),
    )

    expect(model.kind === "lanes" ? model.others?.summary : undefined).toBe(
      "ほかに 4 レーン。動いている 2・止めた 1・済んだ 1",
    )
  })

  it("マージ待ちのレーンは「動いている」に混ぜず、一覧の行と同じ語で数える", () => {
    const model = modelWith(
      viewOf("T-a", "running"),
      viewOf("T-b", "awaiting-merge"),
      viewOf("T-z", "running"),
    )

    expect(model.kind === "lanes" ? model.others?.summary : undefined).toBe(
      "ほかに 2 レーン。動いている 1・マージ待ち 1",
    )
  })

  it("ほかのレーンが無ければ印を持たない", () => {
    const model = modelWith(viewOf("T-z", "running"))

    expect(model.kind === "lanes" ? model.others : "none").toBeUndefined()
  })
})
