import { describe, expect, it } from "vitest"

import { reportPatternOf } from "../../../../../src/server/report/core/usage/report-pattern.ts"
import { reportFigureSchema } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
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
    const placeable = reportFigureSchema.options
      .map((option) => option.shape.kind.value)
      .filter((kind) => kind !== "none")

    expect(PLACED_FIGURE_CASES.map(([kind]) => kind).toSorted()).toEqual(placeable.toSorted())
  })

  it.each(PLACED_FIGURE_CASES)("主役が %s なら %s", (kind, expected) => {
    expect(reportPatternOf({ kind }, "finished")).toBe(expected)
  })

  it.each(NONE_REASON_CASES)("主役が無く、置かない理由が %s なら %s", (reason, expected) => {
    expect(reportPatternOf({ kind: "none", reason }, "finished")).toBe(expected)
  })

  it("終わり方が stopped なら、主役の種類にも置かない理由にも優先して halt", () => {
    const figures: readonly ReportFigureDeclaration[] = [
      ...PLACED_FIGURE_CASES.map(([kind]) => ({ kind })),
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
      ]).toEqual(["measurement", "answer", "none"])
    },
  )
})
