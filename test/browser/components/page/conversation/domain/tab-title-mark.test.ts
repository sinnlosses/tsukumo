import { describe, expect, it } from "vitest"

import {
  endedWhileHiddenOf,
  tabTitleMarkOf,
  tabTitleOf,
  tabTitleProgressOf,
} from "../../../../../../src/browser/components/page/conversation/domain/tab-title-mark.ts"
import { checkedLaneTaskId } from "../../../../../fixture/lane.ts"
import { GROUPED, PHASES, planned } from "../../../../../fixture/work-plan-draft.ts"

describe("tabTitleMarkOf", () => {
  it.each([
    [true, "working", true, "●"],
    [false, "working", false, "…"],
    [false, "failed", false, "✕"],
    [false, "done", true, "✓"],
    [false, "stopped", true, "‖"],
    [false, "done", false, ""],
    [false, "stopped", false, ""],
    [false, "no-report", true, ""],
    [false, "awaiting-answer", true, ""],
  ] as const)(
    "答え待ち %s・最新の結果 %s・隠れて終わった %s なら印は「%s」",
    (pendingActive, newestResult, endedWhileHidden, mark) => {
      expect(tabTitleMarkOf({ pendingActive, newestResult, endedWhileHidden })).toBe(mark)
    },
  )
})

describe("endedWhileHiddenOf", () => {
  it("作業中から完了へ、隠れているあいだに変われば真", () => {
    expect(endedWhileHiddenOf("working", "done", true)).toBe(true)
    expect(endedWhileHiddenOf("awaiting-answer", "stopped", true)).toBe(true)
  })

  it("見ているあいだに終わった・読み込み直後は偽", () => {
    expect(endedWhileHiddenOf("working", "done", false)).toBe(false)
    expect(endedWhileHiddenOf("no-report", "done", true)).toBe(false)
    expect(endedWhileHiddenOf("done", "done", true)).toBe(false)
  })

  it("完了・止めた以外へ変わるなら偽", () => {
    expect(endedWhileHiddenOf("working", "failed", true)).toBe(false)
  })
})

describe("tabTitleOf", () => {
  it("印があれば頭に付け、無ければ元の題", () => {
    expect(tabTitleOf("題", "…")).toBe("… 題")
    expect(tabTitleOf("題", "")).toBe("題")
  })

  it("足す文があれば印と元の題のあいだに挟み、印が無ければ足さない", () => {
    expect(tabTitleOf("題", "…", "2/4 名前")).toBe("… 2/4 名前 · 題")
    expect(tabTitleOf("題", "", "2/4 名前")).toBe("題")
  })
})

describe("tabTitleProgressOf", () => {
  const working = { pendingActive: false, newestResult: "working" } as const

  it("作業中でワークプランがあれば、位置と今のフェーズの名前", () => {
    expect(tabTitleProgressOf({ ...working, plan: planned(PHASES, 1) })).toBe("2/3 架空のフェーズB")
  })

  it("並列のフェーズは、区間で数えた位置と名前を「・」でつなぐ", () => {
    expect(tabTitleProgressOf({ ...working, plan: planned(GROUPED, 1) })).toBe(
      "2/3 架空のフェーズB・架空のフェーズC",
    )
  })

  it("ピルに出ているレーンがあれば、そのレーンのワークプランで導き、頭にタスク ID を足す", () => {
    expect(
      tabTitleProgressOf({
        ...working,
        plan: planned(PHASES, 0),
        lane: { taskId: checkedLaneTaskId("T-a"), plan: planned(PHASES, 1), status: "running" },
      }),
    ).toBe("T-a 2/3 架空のフェーズB")
  })

  it("済んだレーン・止めたレーンを表示中は、位置と名前の代わりにピルの見出しと同じ字を足す", () => {
    const lane = (status: "merged" | "stopped") => ({
      taskId: checkedLaneTaskId("T-a"),
      plan: planned(PHASES, 1),
      status,
    })

    expect(tabTitleProgressOf({ ...working, plan: planned(PHASES, 0), lane: lane("merged") })).toBe(
      "T-a マージ済み",
    )
    expect(
      tabTitleProgressOf({ ...working, plan: planned(PHASES, 0), lane: lane("stopped") }),
    ).toBe("T-a 架空のフェーズBで止めた")
  })

  it("ワークプランが無い作業中は空", () => {
    expect(tabTitleProgressOf({ ...working, plan: { kind: "none" } })).toBe("")
  })

  it("答え待ち・失敗・完了・止めた・答え無しは空", () => {
    const plan = planned(PHASES, 1)
    expect(tabTitleProgressOf({ ...working, pendingActive: true, plan })).toBe("")
    for (const newestResult of ["failed", "done", "stopped", "no-report"] as const) {
      expect(tabTitleProgressOf({ pendingActive: false, newestResult, plan })).toBe("")
    }
  })
})
