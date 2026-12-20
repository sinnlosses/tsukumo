import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { ReportDraft } from "../../../../../../src/server/report/core/rules/draft.ts"
import {
  reportRejectionText,
  reportViolations,
} from "../../../../../../src/server/report/core/rules/report-violation.ts"
import { a2uiReportComponentSchema } from "../../../../../../src/shared/report/a2ui-report-catalog.ts"
import { kinds, reportDraftText } from "../../../../../fixture/report-draft-block.ts"
import { reportDraft } from "../../../../../fixture/report-event.ts"

const slidesDraft = (
  slide: { readonly heading: string; readonly text: string },
  conclusion = "架空の結論。",
): ReportDraft =>
  reportDraft({
    conclusion,
    reportBodyForm: "slides",
    components: z.array(a2uiReportComponentSchema).parse([
      { id: "root", component: "Report", children: ["s1"] },
      { id: "s1", component: "Slide", heading: slide.heading, text: "p1" },
      { id: "p1", component: "Paragraph", text: slide.text },
    ]),
  })

const withHeading = (heading: string) => slidesDraft({ heading, text: "架空の本文。" })

const withText = (text: string) => slidesDraft({ heading: "架空の見出し", text })

describe("スライドの見出しと本文の長さ", () => {
  it("見出しが40字なら通り、41字・疑問文・空なら bad-slide-heading", () => {
    expect(kinds(withHeading("あ".repeat(40)))).toEqual([])
    expect(kinds(withHeading("あ".repeat(41)))).toEqual(["bad-slide-heading"])
    expect(kinds(withHeading("架空の原因は何か？"))).toEqual(["bad-slide-heading"])
    expect(kinds(withHeading(" "))).toEqual(["bad-slide-heading"])
  })

  it("本文が120字なら通り、インラインコードの中身を含めて121字なら long-slide-text", () => {
    expect(kinds(withText("あ".repeat(120)))).toEqual([])
    expect(kinds(withText(`${"あ".repeat(118)}\`abc\``))).toEqual(["long-slide-text"])
  })

  it("差し戻し文はスライドの数と上限を言い、本文を写さず details へ移す直し方を言う", () => {
    const text = reportRejectionText(reportViolations(withText(`${"架空の本文。".repeat(25)}`)))

    expect(text).toContain("120字")
    expect(text).toContain("スライドが1枚")
    expect(text).toContain("`details` へ移す")
    expect(text).not.toContain("架空の本文")
  })

  it("sections の同じ見出しは、今の bad-heading の数のまま", () => {
    const sections = reportDraft({
      sections: [{ heading: "あ".repeat(40), blocks: [reportDraftText("架空の本文。")] }],
    })

    expect(kinds(sections)).toEqual(["bad-heading"])
  })

  it("slides の long-first-sentence の文は Section を名指さず、スライドの本文へ移す", () => {
    const report = slidesDraft(
      { heading: "架空の見出し", text: "架空の本文。" },
      `${"あ".repeat(51)}。`,
    )
    const text = reportRejectionText(reportViolations(report))

    expect(kinds(report)).toEqual(["long-first-sentence"])
    expect(text).toContain("補足は2要素目かスライドの本文へ移す")
    expect(text).not.toContain("Section")
  })
})
