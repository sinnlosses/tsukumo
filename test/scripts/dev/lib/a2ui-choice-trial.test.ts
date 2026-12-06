import { describe, expect, test } from "vitest"

import {
  choiceTrialConditions,
  guideClause,
  guideSystemClause,
  placedFigureOf,
  placedFigureTrialConditions,
  summarizeChoice,
  summarizePlacedFigure,
  type ChoiceResult,
  type PlacedFigureResult,
} from "../../../../scripts/dev/lib/a2ui-choice-trial.ts"
import { trialConditions } from "../../../../scripts/dev/lib/a2ui-write-trial.ts"
import {
  REPORT_NOTATION_PROMPT,
  REPORT_PART_CHOICE_GUIDE,
} from "../../../../src/server/report/core/prompt/report-notation.ts"

describe("部品の選びの測定", () => {
  const caseOf = (
    guide: ChoiceResult["guide"],
    componentNames: readonly string[],
  ): ChoiceResult => ({
    guide,
    firstFaults: [],
    componentNames,
    firstChars: componentNames.length * 100,
  })

  test("条件は形を指定しない題材 × 手引き 4 通り × 2 回で、id が重ならない", () => {
    const conditions = choiceTrialConditions()

    expect(conditions).toHaveLength(32)
    expect(new Set(conditions.map((condition) => condition.id)).size).toBe(32)
    expect(conditions.every((condition) => condition.loading === "full")).toBe(true)
  })

  test("手引きは none で何も足さず、decide は declare の文に記法の条の文面を足す", () => {
    expect(guideClause("none")).toBe("")
    expect(guideClause("declare")).toContain("DECLARE 材料の形")
    expect(guideClause("decide").startsWith(guideClause("declare"))).toBe(true)
    expect(guideClause("decide")).toContain(REPORT_PART_CHOICE_GUIDE)
  })

  test("shipped は依頼文に足さず、system prompt の末尾に記法の条の文面だけを足す", () => {
    expect(guideClause("shipped")).toBe("")
    expect(guideSystemClause("shipped")).toBe(`\n\n${REPORT_PART_CHOICE_GUIDE}`)
    expect(guideSystemClause("decide")).toBe("")
    expect(REPORT_NOTATION_PROMPT).toContain(REPORT_PART_CHOICE_GUIDE)
  })

  test("手引きごとに、Table・配置・図の部品を使った件数を数える", () => {
    const rows = summarizeChoice([
      caseOf("none", ["Report", "Section", "Table"]),
      caseOf("none", ["Report", "Section", "Table", "Paragraph"]),
      caseOf("declare", ["Report", "Section", "Compare", "Row", "Card"]),
      caseOf("declare", []),
    ])

    expect(rows).toEqual([
      {
        guide: "declare",
        count: 2,
        readable: 1,
        firstPass: 2,
        table: 0,
        layout: 1,
        figure: 1,
        kinds: 5,
        chars: 250,
      },
      {
        guide: "none",
        count: 2,
        readable: 2,
        firstPass: 2,
        table: 2,
        layout: 0,
        figure: 0,
        kinds: 3.5,
        chars: 350,
      },
    ])
  })
})

describe("主役の欄の測定", () => {
  test("版の条件は題材 2 件 × 版 2 つ × 5 回の 20 件で、P- で始まる id はほかの条件と重ならない", () => {
    const conditions = placedFigureTrialConditions()
    const others = [...trialConditions(), ...choiceTrialConditions()]

    expect(conditions).toHaveLength(20)
    expect(new Set(conditions.map((condition) => condition.id)).size).toBe(20)
    expect(others.filter((condition) => condition.id.startsWith("P-"))).toEqual([])
    for (const topic of ["N5", "N6"] as const) {
      for (const era of ["before", "after"] as const) {
        expect(
          conditions.filter((condition) => condition.topic === topic && condition.era === era),
        ).toHaveLength(5)
      }
    }
  })

  const root = { id: "root", component: "Report", conclusion: ["架空の結論"], children: ["s1"] }
  const option = { id: "oc", component: "OptionCompare" }

  test.each([
    [
      "figure が指す部品の名前を持つ",
      [{ ...root, figure: "oc" }, option],
      { placedFigure: "OptionCompare" },
    ],
    ["figure が無ければ欄を持たない", [root, option], {}],
    ["figure の指す先が無ければ欄を持たない", [{ ...root, figure: "gone" }, option], {}],
  ])("主役の欄の部品: %s", (_label, components, expected) => {
    expect(placedFigureOf(components)).toEqual(expected)
  })

  test("題材 × 版ごとに、主役の欄の部品の内訳と一発・直った・直らないを数える", () => {
    const result = (
      era: PlacedFigureResult["era"],
      placedFigure: string | undefined,
      outcome: "first-pass" | "fixed" | "unfixed",
    ): PlacedFigureResult => ({
      era,
      topic: "N5",
      firstFaults: outcome === "first-pass" ? [] : ["x"],
      ...(outcome === "first-pass" ? {} : { retryFaults: outcome === "fixed" ? [] : ["x"] }),
      ...(placedFigure === undefined ? {} : { placedFigure }),
      firstChars: 100,
    })

    const rows = summarizePlacedFigure([
      result("after", "OptionCompare", "first-pass"),
      result("after", "OptionCompare", "fixed"),
      result("after", undefined, "unfixed"),
      result("before", "Graph", "first-pass"),
      result("before", "Decisions", "first-pass"),
    ])

    expect(rows).toEqual([
      {
        era: "before",
        topic: "N5",
        count: 2,
        firstPass: 2,
        fixed: 0,
        unfixed: 0,
        stageOnePlaced: 1,
        placed: "Graph 1, Decisions 1",
        chars: 100,
      },
      {
        era: "after",
        topic: "N5",
        count: 3,
        firstPass: 1,
        fixed: 1,
        unfixed: 1,
        stageOnePlaced: 2,
        placed: "OptionCompare 2, なし 1",
        chars: 100,
      },
    ])
  })
})
