import { describe, expect, expectTypeOf, it } from "vitest"

import type { REPORT_REJECTION_MODES } from "../../../../../src/server/report/core/rules/rejection-mode.ts"
import { reportDraft, reportEvent } from "../../../../fixture/report-event.ts"
import { createReportReview, noPlan } from "../../../../fixture/report-review.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

type CountedReason =
  | "long-first-sentence"
  | "sentence-table"
  | "figure-contradiction"
  | "figure-number-mismatch"
  | "plot-forbidden-form"
  | "plot-form-override"
  | "broken-inline-mark"
  | "plot-title-without-number"
  | "long-table"
  | "long-list"
  | "untitled-section"
  | "crowded-notes"
  | "many-emphasis-rows"
  | "bad-heading"
  | "arrow-in-prose"
  | "label-in-item"
  | "labeled-ordered"

describe("本番の表で数えるだけの条", () => {
  it("字数や体裁の条（長い1文目・文の表・長い表と一覧・題の無い節・多い注・強調の行・図の理由の矛盾）は数えるだけの段にある", () => {
    expectTypeOf<(typeof REPORT_REJECTION_MODES)[CountedReason]>().toEqualTypeOf<"count">()
  })

  it("figure の理由と本文の矛盾は差し戻さず通し、描いた report の後ろに条の名前を記録する", () => {
    const review = createReportReview(noPlan)
    const section = (heading: string) =>
      ({
        heading,
        blocks: [{ kind: "text", text: "架空の根拠。", fold: "", aside: "" }],
      }) as const
    const contradicting = reportDraft({
      conclusion: "架空の結論。",
      figure: { kind: "none", reason: "short-answer" },
      sections: [section("架空のセクション1"), section("架空のセクション2")],
    })

    expect(review.judge(contradicting)).toEqual({ kind: "accepted" })
    review.pass(
      reportEvent({
        toolUseId: "toolu_c1",
        conclusion: contradicting.conclusion,
        components: contradicting.components,
        favor: contradicting.favor,
        checks: contradicting.checks,
        workPlanClosing: contradicting.workPlanClosing,
      }),
    )
    const passed = review.pass({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_c1"),
      content: "ok",
      isError: false,
    })

    expect(passed.at(-1)).toMatchObject({
      kind: "report-counted",
      reasons: ["figure-contradiction"],
    })
  })

  it("体裁だけの条（長い見出し）は差し戻さず通し、描いた report の後ろに条の名前を記録する", () => {
    const review = createReportReview(noPlan)
    const section = (heading: string) =>
      ({
        heading,
        blocks: [{ kind: "text", text: "架空の根拠。", fold: "", aside: "" }],
      }) as const
    const draft = reportDraft({
      conclusion: "架空の結論。",
      figure: { kind: "none", reason: "short-answer" },
      sections: [section("あ".repeat(31)), section("架空のセクション2")],
    })

    expect(review.judge(draft)).toEqual({ kind: "accepted" })
    review.pass(
      reportEvent({
        toolUseId: "toolu_c2",
        conclusion: draft.conclusion,
        components: draft.components,
        favor: draft.favor,
        checks: draft.checks,
        workPlanClosing: draft.workPlanClosing,
      }),
    )
    const passed = review.pass({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_c2"),
      content: "ok",
      isError: false,
    })

    expect(passed.at(-1)).toMatchObject({
      kind: "report-counted",
      reasons: expect.arrayContaining(["bad-heading"]),
    })
  })
})
