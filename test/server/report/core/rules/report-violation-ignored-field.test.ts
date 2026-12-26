import { describe, expect, it } from "vitest"

import {
  reportRejectionText,
  reportViolations,
} from "../../../../../src/server/report/core/rules/report-violation.ts"
import { parseLeafComponents } from "../../../../../src/shared/report/report-block.ts"
import { draft, kinds } from "../../../../fixture/report-draft-block.ts"

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1)

const scatter = (rows: number, form: string) => ({
  kind: "plot",
  question: "架空の行数と所要は比例するか",
  relation: "correlate",
  form,
  data: [
    { name: "行数", type: "Q", values: numbers(rows) },
    { name: "所要（秒）", type: "Q", values: numbers(rows) },
  ],
})

const compare = (form: string) => ({
  kind: "plot",
  question: "架空の3つの値の大きさ",
  relation: "compare",
  form,
  data: [
    { name: "指標", type: "N", values: ["架空の一", "架空の二", "架空の三", "架空の四"] },
    { name: "値（件）", type: "Q", values: numbers(4) },
  ],
})

const outlierScatter = (labeled: boolean) => {
  const block = scatter(12, "scatter")
  const [x, y] = block.data
  const names = { name: "名前", type: "N", values: numbers(12).map((n) => `架空${String(n)}`) }
  return {
    ...block,
    data: [...(labeled ? [names] : []), x, { ...y, values: [...numbers(11), 500] }],
  }
}

const table = (extra: Record<string, unknown>) => ({
  kind: "table",
  title: "架空の表",
  columns: ["名前", "値"],
  rows: [["架空の一", "1"]],
  ...extra,
})

const list = (style: string) => ({
  kind: "list",
  style,
  items: [
    { label: "架空の観点A", text: "架空の本文。", source: "架空.ts:1" },
    { label: "架空の観点B", text: "架空の本文。" },
  ],
})

const branched = (style: string) => ({
  kind: "list",
  style,
  items: [
    { label: "架空の観点A", text: "架空の本文。", branch: "架空の分岐" },
    { label: "架空の観点B", text: "架空の本文。" },
  ],
})

const reportOf = (block: unknown) => draft(parseLeafComponents([block]))

describe("reportViolations", () => {
  describe("指定どおりに描けない Plot の form は書き手に返す", () => {
    it.each([
      ["行が足りない scatter", scatter(8, "scatter")],
      ["名前の列がある numberLine", compare("numberLine")],
      ["描き方の無い stats", compare("stats")],
      ["置いてはならない pie", compare("pie")],
      ["名前の列が無く外れ値がある scatter", outlierScatter(false)],
    ])("%s は違反", (_name, block) => {
      expect(kinds(reportOf(block))).toContain("undrawn-plot-form")
    })

    it.each([
      ["行が足りる scatter", scatter(12, "scatter")],
      ["form が auto", scatter(8, "auto")],
      ["table の指定", compare("table")],
      ["描ける bar", compare("bar")],
      ["名前の列があり外れ値がある scatter", outlierScatter(true)],
    ])("%s は違反でない", (_name, block) => {
      expect(kinds(reportOf(block))).not.toContain("undrawn-plot-form")
    })

    it("差し戻し文は指定された form の名前を言う", () => {
      expect(reportRejectionText(reportViolations(reportOf(compare("stats"))))).toContain(
        "（`stats`）",
      )
    })

    it("差し戻し文は指定された form の描ける条件だけを言う", () => {
      const text = reportRejectionText(reportViolations(reportOf(outlierScatter(false))))

      expect(text).toContain("外れ値があるなら名前の列")
      expect(text).not.toContain("`numberLine` は")
    })
  })

  describe("描かれない欄は書き手に返す", () => {
    it("heat の無い表の totals は違反で、heat があれば違反でない", () => {
      expect(kinds(reportOf(table({ totals: true })))).toContain("totals-without-heat")
      expect(kinds(reportOf(table({ totals: true, heat: { from: 1, to: 1 } })))).not.toContain(
        "totals-without-heat",
      )
    })

    it("flow でない ItemList の source は違反で、flow なら違反でない", () => {
      expect(kinds(reportOf(list("cards")))).toContain("source-without-flow")
      expect(kinds(reportOf(list("flow")))).not.toContain("source-without-flow")
    })

    it.each(["bullet", "ordered", "check", "cards"])(
      "%s の ItemList の branch は違反で、差し戻し文は直し方を言う",
      (style) => {
        const violations = reportViolations(reportOf(branched(style)))

        expect(violations.map((violation) => violation.kind)).toContain("branch-without-flow")
        expect(reportRejectionText(violations)).toContain(
          "`text` に書くか `style` を `flow` にする",
        )
      },
    )

    it("flow の ItemList の branch は違反でない", () => {
      expect(kinds(reportOf(branched("flow")))).not.toContain("branch-without-flow")
    })
  })
})
