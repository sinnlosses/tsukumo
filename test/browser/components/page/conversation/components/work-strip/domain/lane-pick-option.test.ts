import { describe, expect, it } from "vitest"

import {
  type LanePickModel,
  lanePickModelOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-pick-option.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import { shownLaneOf } from "../../../../../../../../src/browser/components/page/conversation/domain/shown-lane.ts"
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

/** T-z を選んだ依頼。 */
function modelWith(...views: readonly LaneView[]): LanePickModel {
  const lane = shownLaneOf(
    views,
    {
      kind: "picked",
      exchange: 1,
      taskId: checkedLaneTaskId("T-z"),
      run: laneOf("T-z", "wf-T-z").run,
      settledWhenPicked: true,
    },
    1,
    [],
  )
  return lanePickModelOf(lane)
}

function lanesOf(model: LanePickModel) {
  if (model.kind !== "lanes") {
    throw new Error("レーンを出す依頼のはず")
  }
  return model
}

describe("lanePickModelOf のタブ", () => {
  it("開始の順に、動いているは割合つきの横棒・済んだはチェック・止めたは四角の印を持つ", () => {
    const { tabs } = lanesOf(
      modelWith(
        viewOf("T-a", "running", 1),
        viewOf("T-b", "stopped"),
        viewOf("T-c", "merged"),
        viewOf("T-d", "awaiting-merge", 2),
        viewOf("T-z", "running"),
      ),
    )

    expect(tabs.map((tab) => tab.mark)).toEqual([
      { kind: "bar", taskId: "T-a", fill: 0.25 },
      { kind: "square", taskId: "T-b" },
      { kind: "check", taskId: "T-c" },
      { kind: "bar", taskId: "T-d", fill: 0.5 },
      { kind: "bar", taskId: "T-z", fill: 0.25 },
    ])
  })

  it("位置は選んだタブだけが持ち、読み上げの名前はタスク ID・状態・位置・題の順に言う", () => {
    const { tabs } = lanesOf(modelWith(viewOf("T-a", "awaiting-merge"), viewOf("T-z", "running")))

    expect(tabs.map((tab) => [tab.selected, tab.position, tab.label])).toEqual([
      [false, "", "T-a、マージ待ち、架空の題 T-a"],
      [true, "2/4", "T-z、動いている、2/4、架空の題 T-z"],
    ])
  })

  it("決着したレーンを選んでも、タブは位置を持たない", () => {
    const { tabs } = lanesOf(modelWith(viewOf("T-a", "running"), viewOf("T-z", "stopped")))

    expect(tabs.map((tab) => tab.label)).toEqual([
      "T-a、動いている、架空の題 T-a",
      "T-z、止めた、架空の題 T-z",
    ])
  })

  it("レーンが1本のときだけ、そのレーンの題を持つ", () => {
    expect(lanesOf(modelWith(viewOf("T-z", "running"))).soleTitle).toBe("架空の題 T-z")
    expect(lanesOf(modelWith(viewOf("T-a", "running"), viewOf("T-z", "running"))).soleTitle).toBe(
      "",
    )
  })
})
