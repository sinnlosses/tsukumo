import { describe, expect, it } from "vitest"
import { z } from "zod"

import { reportViolations } from "../../../../src/server/report/core/rules/report-violation.ts"
import { a2uiReportComponentSchema } from "../../../../src/shared/report/a2ui-report-catalog.ts"
import { reportDraft } from "../../../fixture/report-event.ts"

// 部品の一覧（`components`）を直接入力にして、配置の部品の中の内容部品も同じ検査にかかることを確かめる。

const parts = (...raw: readonly Record<string, unknown>[]) =>
  z.array(a2uiReportComponentSchema).parse(raw)

const paragraph = (id: string, text: string) => ({
  id,
  component: "Paragraph",
  text,
  fold: "",
  aside: "",
})

const kindsOf = (report: Parameters<typeof reportDraft>[0], kind: string) =>
  reportViolations(reportDraft(report)).filter((violation) => violation.kind === kind)

describe("components を入力にした字・印・番号の検査", () => {
  it("Row の中の段落と振り返りの要約の壊れた印を数える", () => {
    const components = parts(
      {
        id: "root",
        component: "Report",
        children: ["s1"],
        retrospective: { summary: "架空の {{y}}", drafts: [] },
      },
      {
        id: "s1",
        component: "Section",
        heading: "架空のセクション",
        children: ["row"],
      },
      { id: "row", component: "Row", children: ["p1"] },
      paragraph("p1", "架空の {{x}}"),
    )

    expect(kindsOf({ components }, "broken-inline-mark")).toEqual([
      { kind: "broken-inline-mark", count: 2 },
    ])
  })

  it("Card の先頭の見出しの段落の語を平語として見つける", () => {
    const components = parts(
      { id: "root", component: "Report", children: ["s1"] },
      {
        id: "s1",
        component: "Section",
        heading: "架空のセクション",
        children: ["card"],
      },
      { id: "card", component: "Card", child: "col" },
      { id: "col", component: "Column", children: ["title", "p1"] },
      paragraph("title", "架空の再演の枠"),
      paragraph("p1", "架空の段落。"),
    )

    expect(kindsOf({ components }, "plain-word")).toEqual([
      { kind: "plain-word", count: 1, spellings: ["再演"] },
    ])
  })

  it("旧い形の panel の題は、Card の先頭の見出しの段落として壊れた印・矢印にも読まれる", () => {
    const panel = {
      kind: "panel",
      title: "架空の {{x}} と 甲 → 乙 と 1.2",
      blocks: [{ kind: "text", text: "架空の段落。", fold: "", aside: "" }],
      fold: "",
      aside: "",
    }
    const sections = [{ heading: "", blocks: [panel] }]

    expect(kindsOf({ sections }, "broken-inline-mark")).toEqual([
      { kind: "broken-inline-mark", count: 1 },
    ])
    expect(kindsOf({ sections }, "arrow-in-prose")).toEqual([{ kind: "arrow-in-prose", count: 1 }])
  })
})
