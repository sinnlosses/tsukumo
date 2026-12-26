import { describe, expect, it } from "vitest"

import { nextWorkPlan } from "../../../src/shared/session/work-plan-fold.ts"
import { phaseShiftOf } from "../../../src/shared/session/work-plan-shift.ts"
import {
  type LatestWorkPlan,
  parseWorkPlan,
  parseWorkPlanClosing,
  plannedPhasesOf,
  type WorkPlanEntry,
} from "../../../src/shared/session/work-plan.ts"
import { GROUPED, next, PHASES } from "../../fixture/work-plan-draft.ts"

describe("parseWorkPlan のフェーズのまとめ", () => {
  it("空白だけのまとめは無いものに畳む", () => {
    expect(parseWorkPlan({ phases: PHASES, current: 0, phaseSummary: " \n" })).toEqual({
      phases: PHASES,
      phaseIds: [],
      current: 0,
      finishedInGroup: [],
      phaseSummary: "",
      delegatedRange: { kind: "none" },
      skippedPhases: [],
      awaitingSummary: { kind: "none" },
    })
  })

  it.each([0, 1, 3])(
    "位置 %i ではまとめが無くても読める（要否は WorkPlanReview が見る）",
    (current) => {
      expect(parseWorkPlan({ phases: PHASES, current })?.phaseSummary).toBe("")
    },
  )

  it("3文以上のまとめもそのまま受け付ける", () => {
    expect(
      parseWorkPlan({ phases: PHASES, current: 1, phaseSummary: "一つ目。二つ目。三つ目。" })
        ?.phaseSummary,
    ).toBe("一つ目。二つ目。三つ目。")
  })

  it("文字列でないまとめは受け付けない", () => {
    expect(parseWorkPlan({ phases: PHASES, current: 0, phaseSummary: 1 })).toBeUndefined()
  })
})

describe("parseWorkPlan の並列のフェーズ", () => {
  it("フェーズの名前と並列のフェーズの混ざった並びと、今の並列のフェーズの中で済んだフェーズを読む", () => {
    expect(
      parseWorkPlan({
        phases: GROUPED,
        current: 1,
        finishedInGroup: ["架空のフェーズC"],
        phaseSummary: "架空のまとめ。",
      }),
    ).toEqual(next(GROUPED, 1, "架空のまとめ。", ["架空のフェーズC"]))
  })

  it("finishedInGroup を持たない前の呼び出しは、空の finishedInGroup として読む", () => {
    expect(parseWorkPlan({ phases: PHASES, current: 1, phaseSummary: "架空のまとめ。" })).toEqual(
      next(PHASES, 1, "架空のまとめ。"),
    )
    expect(parseWorkPlan({ phases: GROUPED, current: 1, phaseSummary: "架空のまとめ。" })).toEqual(
      next(GROUPED, 1, "架空のまとめ。"),
    )
  })

  it("1フェーズだけ・名前の重なる・空白だけの名前を含む並列のフェーズは受け付けない", () => {
    for (const group of [
      ["架空のフェーズB"],
      ["架空のフェーズB", "架空のフェーズB"],
      ["架空のフェーズB", " "],
    ]) {
      expect(parseWorkPlan({ phases: ["架空のフェーズA", group], current: 0 })).toBeUndefined()
    }
  })

  it("finishedInGroup は今の並列のフェーズの一部の名前だけを受け付ける", () => {
    const summary = "架空のまとめ。"
    for (const [current, finishedInGroup] of [
      [0, ["架空のフェーズB"]],
      [1, ["架空のフェーズD"]],
      [1, ["架空のフェーズB", "架空のフェーズC"]],
      [1, ["架空のフェーズB", "架空のフェーズB"]],
    ] as const) {
      expect(
        parseWorkPlan({ phases: GROUPED, current, finishedInGroup, phaseSummary: summary }),
      ).toBeUndefined()
    }
  })

  it("並列のフェーズの中のフェーズが済んだ途中の位置は、まとめが無くても読める", () => {
    expect(
      parseWorkPlan({
        phases: [["架空のフェーズA", "架空のフェーズB"]],
        current: 0,
        finishedInGroup: ["架空のフェーズB"],
      })?.finishedInGroup,
    ).toEqual(["架空のフェーズB"])
  })
})

describe("parseWorkPlan の飛ばしたフェーズ", () => {
  it("この呼び出しで済んでいるフェーズの名前を読み、省けば空にする", () => {
    expect(
      parseWorkPlan({
        phases: GROUPED,
        current: 1,
        finishedInGroup: ["架空のフェーズC"],
        phaseSummary: "架空のまとめ。",
        skippedPhases: ["架空のフェーズA", "架空のフェーズC"],
      })?.skippedPhases,
    ).toEqual(["架空のフェーズA", "架空のフェーズC"])
    expect(parseWorkPlan({ phases: PHASES, current: 0 })?.skippedPhases).toEqual([])
  })

  it.each([
    ["phases に無い名前", ["架空のフェーズZ"]],
    ["済んでいないフェーズ", ["架空のフェーズB"]],
    ["重なる名前", ["架空のフェーズA", "架空のフェーズA"]],
  ])("%s は受け付けない", (_, skippedPhases) => {
    expect(
      parseWorkPlan({ phases: GROUPED, current: 1, phaseSummary: "架空のまとめ。", skippedPhases }),
    ).toBeUndefined()
  })
})

describe("parseWorkPlan のフェーズの id", () => {
  const withId = (id: string, name: string) => ({ id, name })

  it("{ id, name } の並びは名前の並びに写し、id を並列のフェーズの中も含めて読み順に平らにして持つ", () => {
    expect(
      parseWorkPlan({
        phases: [
          withId("架空のid1", "架空のフェーズA"),
          [withId("架空のid2", "架空のフェーズB"), withId("架空のid3", "架空のフェーズC")],
          withId("架空のid4", "架空のフェーズD"),
        ],
        current: 0,
      }),
    ).toEqual({
      ...next(GROUPED, 0),
      phaseIds: ["架空のid1", "架空のid2", "架空のid3", "架空のid4"],
    })
  })

  it.each([
    ["一部のフェーズにだけ id がある", [withId("架空のid1", "架空のフェーズA"), "架空のフェーズB"]],
    [
      "並列のフェーズの中で id が欠ける",
      [
        withId("架空のid1", "架空のフェーズA"),
        [withId("架空のid2", "架空のフェーズB"), "架空のフェーズC"],
      ],
    ],
    [
      "id が重なる",
      [withId("架空のid1", "架空のフェーズA"), withId("架空のid1", "架空のフェーズB")],
    ],
    [
      "空白だけの id を持つ",
      [withId(" ", "架空のフェーズA"), withId("架空のid2", "架空のフェーズB")],
    ],
  ])("%s並びは受け付けない", (_, phases) => {
    expect(parseWorkPlan({ phases, current: 0 })).toBeUndefined()
  })
})

describe("plannedPhasesOf の飛ばしたフェーズ", () => {
  const skippedPlan = (skippedPhases: readonly string[]) => ({
    phases: PHASES,
    current: 2,
    finishedInGroup: [],
    skippedPhases,
  })

  it("済んだフェーズのうち名前が skippedPhases にあるフェーズだけが skipped で、state は済んだフェーズのまま", () => {
    const phases = plannedPhasesOf(skippedPlan(["架空のフェーズA"]))

    expect(phases.map((phase) => [phase.state, phase.skipped])).toEqual([
      ["done", true],
      ["done", false],
      ["current", false],
    ])
  })

  it("済んでいないフェーズは名前が skippedPhases にあっても skipped にしない", () => {
    expect(plannedPhasesOf(skippedPlan(["架空のフェーズC"])).map((phase) => phase.skipped)).toEqual(
      [false, false, false],
    )
  })

  it("飛ばしても済み具合・番号・フェーズの数え方は済んだフェーズと同じ", () => {
    const plain = skippedPlan([])
    const skipped = skippedPlan(["架空のフェーズB"])

    expect(plannedPhasesOf(skipped).map(({ index, key, state }) => [index, key, state])).toEqual(
      plannedPhasesOf(plain).map(({ index, key, state }) => [index, key, state]),
    )
  })

  it("飛ばしたフェーズを済ませた中間レポートは skipped を持ち、work_plan 経由と phase_result 経由で同じになる", () => {
    const range = { kind: "range", first: 1, count: 2 } as const
    const phases = ["架空の計画", "架空の実装A", "架空の実装B", "架空のレビュー"]
    const before: LatestWorkPlan = { kind: "planned", ...next(phases, 1), delegatedRange: range }
    const viaPlan = {
      ...next(phases, 2, "飛ばしたわけ。"),
      delegatedRange: range,
      skippedPhases: ["架空の実装A"],
    }
    const viaReturn = nextWorkPlan(before, {
      kind: "delegate-returned",
      handback: { kind: "phase-skipped", position: { kind: "numbered", phase: 1, count: 2 } },
    })

    expect(viaReturn.kind === "none" ? [] : plannedPhasesOf(viaReturn)).toEqual(
      plannedPhasesOf(viaPlan),
    )
    expect(phaseShiftOf(before, viaPlan).finished).toMatchObject({
      kind: "finished",
      skipped: true,
    })
    expect(phaseShiftOf(before, next(phases, 2, "架空のまとめ。")).finished).toMatchObject({
      kind: "finished",
      skipped: false,
    })
  })
})

describe("parseWorkPlanClosing", () => {
  it("finished と stopped はそのまま読み、無い・形の崩れは none に畳む", () => {
    expect([undefined, "finished", "stopped", "done", 1].map(parseWorkPlanClosing)).toEqual([
      "none",
      "finished",
      "stopped",
      "none",
      "none",
    ])
  })
})

describe("parseWorkPlan の委譲先のフェーズの範囲", () => {
  const read = (delegatedRange: unknown, phases: readonly WorkPlanEntry[] = GROUPED) =>
    parseWorkPlan({ phases, current: 0, delegatedRange })?.delegatedRange

  it.each([
    ["無ければ none", undefined, { kind: "none" }],
    ["あれば first と count を読む", { first: 1, count: 2 }, { kind: "range", first: 1, count: 2 }],
    ["count が無ければ pending に読む", { first: 1 }, { kind: "pending", first: 1 }],
    [
      "端が並列のフェーズの端に揃っていれば中に並列のフェーズを含んでよい",
      { first: 0, count: 4 },
      { kind: "range", first: 0, count: 4 },
    ],
    [
      "端が並列のフェーズの端に揃っていれば中に並列のフェーズを含んでよい（先頭が途中）",
      { first: 1, count: 3 },
      { kind: "range", first: 1, count: 3 },
    ],
  ])("%s", (_, range, expected) => {
    expect(read(range)).toEqual(expected)
  })

  it.each([
    { first: 1, count: 1 },
    { first: 2, count: 1 },
    { first: 3, count: 2 },
    { first: 0, count: 5 },
    { first: -1, count: 2 },
    { first: 0, count: 0 },
    { first: 0.5, count: 2 },
    { first: 2 },
    { first: 5 },
    "range",
  ])("並列のフェーズをまたぐ・並びをはみ出す・整数でない範囲は受け付けない: %j", (range) => {
    expect(parseWorkPlan({ phases: GROUPED, current: 0, delegatedRange: range })).toBeUndefined()
  })
})

describe("parseWorkPlan の見積もり", () => {
  const read = (estimate: unknown) => parseWorkPlan({ phases: PHASES, current: 0, estimate })

  it("欄を省けば見積もりは無い", () => {
    expect(parseWorkPlan({ phases: PHASES, current: 0 })?.estimate).toBeUndefined()
  })

  it.each([
    { minMinutes: 1, maxMinutes: 1 },
    { minMinutes: 10, maxMinutes: 30 },
    { minMinutes: 160, maxMinutes: 480 },
  ])("下限以上・下限の3倍以下・480分以下の整数は受け付ける: %j", (estimate) => {
    expect(read(estimate)?.estimate).toEqual(estimate)
  })

  it.each([
    { minMinutes: 1.5, maxMinutes: 3 },
    { minMinutes: 5, maxMinutes: 10.5 },
    { minMinutes: 0, maxMinutes: 1 },
    { minMinutes: -2, maxMinutes: 5 },
    { minMinutes: 10, maxMinutes: 5 },
    { minMinutes: 10, maxMinutes: 31 },
    { minMinutes: 200, maxMinutes: 481 },
    { minMinutes: 10 },
    "30分",
  ])("整数でない・1未満・範囲の逆転・3倍超・480分超は受け付けない: %j", (estimate) => {
    expect(read(estimate)).toBeUndefined()
  })
})
