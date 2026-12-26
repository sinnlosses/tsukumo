import { describe, expect, it } from "vitest"

import { phaseShiftOf } from "../../../src/shared/session/work-plan-shift.ts"
import {
  currentPhaseOf,
  type LatestWorkPlan,
  plannedPhasesOf,
  type WorkPlan,
} from "../../../src/shared/session/work-plan.ts"
import { GROUPED, next, PHASES, planned } from "../../fixture/work-plan-draft.ts"

describe("並列のフェーズの中のフェーズを済ませる順", () => {
  const stateOf = (plan: LatestWorkPlan) =>
    plan.kind === "planned" ? plannedPhasesOf(plan).map((phase) => phase.state) : []

  it("後ろの番号から済ませても、済んだフェーズは戻らず、全部のフェーズが済みになる", () => {
    const steps = [
      planned(GROUPED, 1),
      planned(GROUPED, 1, ["架空のフェーズC"]),
      planned(GROUPED, 2),
      planned(GROUPED, 3),
    ]

    expect(steps.map(stateOf)).toEqual([
      ["done", "current", "current", "upcoming"],
      ["done", "current", "done", "upcoming"],
      ["done", "done", "done", "current"],
      ["done", "done", "done", "done"],
    ])
  })

  it("済んだ順が前後しても、中間レポートはフェーズごとに1つずつ、済んだフェーズの番号で出る", () => {
    const backward = [
      phaseShiftOf(planned(GROUPED, 1), next(GROUPED, 1, "Cのまとめ。", ["架空のフェーズC"])),
      phaseShiftOf(planned(GROUPED, 1, ["架空のフェーズC"]), next(GROUPED, 2, "Bのまとめ。")),
    ]
    const forward = [
      phaseShiftOf(planned(GROUPED, 1), next(GROUPED, 1, "Bのまとめ。", ["架空のフェーズB"])),
      phaseShiftOf(planned(GROUPED, 1, ["架空のフェーズB"]), next(GROUPED, 2, "Cのまとめ。")),
    ]

    expect(backward.map((shift) => shift.finished)).toEqual([
      { kind: "finished", label: "3/4 架空のフェーズC", summary: "Cのまとめ。", skipped: false },
      { kind: "finished", label: "2/4 架空のフェーズB", summary: "Bのまとめ。", skipped: false },
    ])
    expect(forward.map((shift) => shift.finished)).toEqual([
      { kind: "finished", label: "2/4 架空のフェーズB", summary: "Bのまとめ。", skipped: false },
      { kind: "finished", label: "3/4 架空のフェーズC", summary: "Cのまとめ。", skipped: false },
    ])
  })

  it("今のフェーズが2つ以上なら、今のフェーズは番号と名前をつないで言う", () => {
    expect(currentPhaseOf(planned(GROUPED, 1))).toEqual({
      kind: "phase",
      indexes: [1, 2],
      count: 4,
      name: "架空のフェーズB・架空のフェーズC",
      range: { kind: "none" },
    })
  })
})

describe("phaseShiftOf", () => {
  it("フェーズを進めると、終えたフェーズのまとめを出す", () => {
    expect(phaseShiftOf(planned(PHASES, 0), next(PHASES, 1, "架空のまとめ。"))).toEqual({
      finished: {
        kind: "finished",
        label: "1/3 架空のフェーズA",
        summary: "架空のまとめ。",
        skipped: false,
      },
    })
  })

  it("進めながら後ろのフェーズを組み替えても、終えたフェーズを名前で見つける", () => {
    const reordered = ["架空のフェーズA", "架空のフェーズD", "架空のフェーズC"]

    expect(phaseShiftOf(planned(PHASES, 0), next(reordered, 1, "架空のまとめ。"))).toEqual({
      finished: {
        kind: "finished",
        label: "1/3 架空のフェーズA",
        summary: "架空のまとめ。",
        skipped: false,
      },
    })
  })

  it("同じ名前のフェーズが並んでも、済んだ同じ名前のフェーズを今のフェーズと取り違えない", () => {
    const repeated = ["架空の検証", "架空の直し", "架空の検証"]

    expect(phaseShiftOf(planned(repeated, 2), next(repeated, 2, "架空のまとめ。"))).toEqual({
      finished: { kind: "none" },
    })
    expect(phaseShiftOf(planned(repeated, 0), next(repeated, 1, "架空のまとめ。"))).toEqual({
      finished: {
        kind: "finished",
        label: "1/3 架空の検証",
        summary: "架空のまとめ。",
        skipped: false,
      },
    })
  })

  it.each<[string, LatestWorkPlan, WorkPlan]>([
    ["フェーズが戻ったとき", planned(PHASES, 2), next(PHASES, 1, "架空のまとめ。")],
    [
      "前の今のフェーズが並びから消えたとき",
      planned(PHASES, 0),
      next(["架空のフェーズD", "架空のフェーズE", "架空のフェーズC"], 1, "架空のまとめ。"),
    ],
    ["今のフェーズが変わらない送り直し", planned(PHASES, 1), next(PHASES, 1, "架空のまとめ。")],
    [
      "今のフェーズが変わらない組み替え",
      planned(PHASES, 1),
      next([...PHASES, "架空のフェーズD"], 1, "架空のまとめ。"),
    ],
  ])("%sは、中間レポートを出さない", (_, before, after) => {
    expect(phaseShiftOf(before, after)).toEqual({ finished: { kind: "none" } })
  })

  it("まとめ待ちのフェーズが済んだままなら、位置の同じ呼び出しのまとめをそのフェーズの中間レポートにする", () => {
    const awaiting: LatestWorkPlan = {
      kind: "planned",
      ...next(PHASES, 1),
      awaitingSummary: { kind: "awaiting", key: "架空のフェーズA\u00000" },
    }

    expect(phaseShiftOf(awaiting, next(PHASES, 1, "架空のまとめ。"))).toEqual({
      finished: {
        kind: "finished",
        label: "1/3 架空のフェーズA",
        summary: "架空のまとめ。",
        skipped: false,
      },
    })
    expect(phaseShiftOf(awaiting, next(PHASES, 1)).finished).toEqual({ kind: "none" })
    expect(phaseShiftOf(awaiting, next(PHASES, 0, "架空のまとめ。")).finished).toEqual({
      kind: "none",
    })
    expect(phaseShiftOf(planned(PHASES, 1), next(PHASES, 1, "架空のまとめ。")).finished).toEqual({
      kind: "none",
    })
  })

  it("依頼で最初のワークプランと、全部のフェーズを終えたワークプランでは何も出さない", () => {
    const nothing = { finished: { kind: "none" } }

    expect(phaseShiftOf({ kind: "none" }, next(PHASES, 1, "架空のまとめ。"))).toEqual(nothing)
    expect(phaseShiftOf(planned(PHASES, 2), next(PHASES, 3, "架空のまとめ。"))).toEqual(nothing)
    expect(phaseShiftOf(planned(["架空のフェーズA"], 0), next(["架空のフェーズA"], 1))).toEqual(
      nothing,
    )
  })
})
