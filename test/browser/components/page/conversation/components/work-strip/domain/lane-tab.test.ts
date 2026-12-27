import { describe, expect, it } from "vitest"

import { MAIN_ROW_ID } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-section.ts"
import {
  type LaneTab,
  laneTabFitOf,
  moreSummaryOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-tab.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { checkedLaneTaskId } from "../../../../../../../fixture/lane.ts"

const MAIN = MAIN_ROW_ID

/** 幅は全部のタブが 50、間は 4、「ほか」は counts が 40・plain が 30。 */
function fitOf(
  available: number,
  tabs: readonly (readonly [taskId: string, status: LaneStatus, selected?: "selected"])[],
) {
  return laneTabFitOf({
    available,
    gap: 4,
    tabs: tabs.map(([taskId, status, selected]) => ({
      taskId: checkedLaneTaskId(taskId),
      width: 50,
      status,
      selected: selected !== undefined,
    })),
    moreWidth: { counts: 40, plain: 30 },
  })
}

const THREE = [
  ["T-a", "running", "selected"],
  ["T-b", "running"],
  ["T-c", "running"],
] as const

describe("laneTabFitOf", () => {
  it("間を含めてちょうど収まれば全部出し、1px 足りなければ「ほか」へ送る", () => {
    expect(fitOf(158, THREE)).toEqual({ shown: ["T-a", "T-b", "T-c"], more: "none" })
    expect(fitOf(157, THREE)).toEqual({ shown: ["T-a", "T-b"], more: "counts" })
  })

  it("選んだタブと状態ごとの数も収まらなければ「ほか n」にする", () => {
    expect(fitOf(94, THREE)).toEqual({ shown: ["T-a"], more: "counts" })
    expect(fitOf(93, THREE)).toEqual({ shown: ["T-a"], more: "plain" })
  })

  it("タブが選んだ1つだけなら、収まらなくても「ほか」を出さない", () => {
    expect(fitOf(10, [["T-a", "running", "selected"]])).toEqual({ shown: ["T-a"], more: "none" })
  })

  it("まだ測れない幅 0 では全部出す", () => {
    expect(fitOf(0, THREE)).toEqual({ shown: ["T-a", "T-b", "T-c"], more: "none" })
  })

  it("済んだ・止めた・動いているの順に、同じ状態では開始の遅いレーンから送り、残りは開始の順のまま並ぶ", () => {
    const tabs = [
      [MAIN, "running"],
      ["T-a", "merged"],
      ["T-b", "running"],
      ["T-c", "stopped"],
      ["T-d", "merged"],
      ["T-e", "awaiting-merge"],
      ["T-f", "running", "selected"],
    ] as const
    const shownWith = (count: number): readonly string[] => fitOf(count * 54 + 40, tabs).shown

    expect(shownWith(6)).toEqual([MAIN, "T-a", "T-b", "T-c", "T-e", "T-f"])
    expect(shownWith(5)).toEqual([MAIN, "T-b", "T-c", "T-e", "T-f"])
    expect(shownWith(4)).toEqual([MAIN, "T-b", "T-e", "T-f"])
    expect(shownWith(3)).toEqual([MAIN, "T-b", "T-f"])
    expect(shownWith(2)).toEqual([MAIN, "T-f"])
    expect(shownWith(1)).toEqual(["T-f"])
  })

  it("済んだレーンでも、選んでいれば残る", () => {
    expect(
      fitOf(94, [
        ["T-a", "running"],
        ["T-b", "merged", "selected"],
      ]).shown,
    ).toEqual(["T-b"])
  })
})

function tabOf(taskId: string, status: LaneStatus): LaneTab {
  const id = checkedLaneTaskId(taskId)
  return {
    taskId: id,
    status,
    mark: { kind: "square", taskId: id },
    position: "",
    selected: false,
    title: "",
    label: "",
  }
}

describe("moreSummaryOf", () => {
  it.each([
    [
      "レーンだけ",
      [
        tabOf("T-a", "merged"),
        tabOf("T-b", "running"),
        tabOf("T-c", "awaiting-merge"),
        tabOf("T-d", "running"),
        tabOf("T-e", "stopped"),
      ],
      "ほかに 5 レーン。動いている 2・マージ待ち 1・止めた 1・済んだ 1",
    ],
    [
      "「メイン」とレーン",
      [tabOf(MAIN, "running"), tabOf("T-a", "running")],
      "ほかに メインと 1 レーン。動いている 1",
    ],
    ["「メイン」だけ", [tabOf(MAIN, "running")], "ほかに メイン"],
  ])("%s", (_name, hidden, summary) => {
    expect(moreSummaryOf(hidden)).toBe(summary)
  })
})
