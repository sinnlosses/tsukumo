import { describe, expect, it } from "vitest"

import { reportPatternOf } from "../../../../../src/server/report/core/usage/report-pattern.ts"
import { PLACED_FIGURE_KINDS } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { ReportFigureDeclaration } from "../../../../../src/shared/report/report-outline.ts"

const PLACED_FIGURE_CASES = [
  ["chart", "measurement"],
  ["plot", "measurement"],
  ["stats", "measurement"],
  ["compare", "change"],
  ["image", "change"],
  ["graph", "structure"],
  ["mermaid", "structure"],
  ["svg", "structure"],
  ["timeline", "timeline"],
  ["decisions", "decision"],
  ["shots", "change"],
  ["samples", "measurement"],
  ["causeChain", "diagnosis"],
  ["claims", "research"],
  ["haltPoint", "halt"],
  ["taskGraph", "tasks"],
] as const

const OPTION_COMPARE_CASES = [
  [false, "proposal"],
  [true, "decision"],
] as const

const NONE_REASON_CASES = [
  ["short-answer", "answer"],
  ["no-shape", "none"],
  ["single-value", "none"],
  ["no-material", "none"],
  ["unrecorded", "none"],
] as const

describe("reportPatternOf", () => {
  it("例の種類は、主役の欄に置ける種類と過不足なく一致する", () => {
    expect([...PLACED_FIGURE_CASES.map(([kind]) => kind), "optionCompare"].toSorted()).toEqual(
      [...PLACED_FIGURE_KINDS].toSorted(),
    )
  })

  it.each(PLACED_FIGURE_CASES)("主役が %s なら %s", (kind, expected) => {
    expect(reportPatternOf({ kind }, "finished")).toBe(expected)
  })

  it.each(OPTION_COMPARE_CASES)(
    "主役が選択肢の比較で、採否の印を持つ案があるか（%s）で %s",
    (decided, expected) => {
      expect(reportPatternOf({ kind: "optionCompare", decided }, "finished")).toBe(expected)
    },
  )

  it.each(NONE_REASON_CASES)("主役が無く、置かない理由が %s なら %s", (reason, expected) => {
    expect(reportPatternOf({ kind: "none", reason }, "finished")).toBe(expected)
  })

  it("終わり方が stopped なら、主役の種類にも置かない理由にも優先して halt", () => {
    const figures: readonly ReportFigureDeclaration[] = [
      ...PLACED_FIGURE_CASES.map(([kind]) => ({ kind })),
      ...OPTION_COMPARE_CASES.map(([decided]) => ({ kind: "optionCompare", decided }) as const),
      ...NONE_REASON_CASES.map(([reason]) => ({ kind: "none", reason }) as const),
    ]

    expect(figures.map((figure) => reportPatternOf(figure, "stopped"))).toEqual(
      figures.map(() => "halt"),
    )
  })

  it.each(["finished", "awaiting-answer", "none"] as const)(
    "終わり方が %s なら、主役の種類と置かない理由で決まる",
    (outcome) => {
      expect([
        reportPatternOf({ kind: "chart" }, outcome),
        reportPatternOf({ kind: "none", reason: "short-answer" }, outcome),
        reportPatternOf({ kind: "none", reason: "no-shape" }, outcome),
        reportPatternOf({ kind: "haltPoint" }, outcome),
      ]).toEqual(["measurement", "answer", "none", "halt"])
    },
  )
})
