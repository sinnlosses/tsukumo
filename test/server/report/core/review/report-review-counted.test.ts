import { describe, expect, expectTypeOf, it } from "vitest"

import type { REPORT_REJECTION_MODES } from "../../../../../src/server/report/core/rules/rejection-mode.ts"
import { reportDraft, reportEvent } from "../../../../fixture/report-event.ts"
import { createReportReview, noPlan } from "../../../../fixture/report-review.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

type CountedReason =
  | "long-first-sentence"
  | "sentence-table"
  | "figure-contradiction"
  | "broken-inline-mark"
  | "long-table"
  | "long-list"
  | "untitled-section"
  | "crowded-notes"
  | "bad-heading"
  | "arrow-in-prose"
  | "label-in-item"
  | "labeled-ordered"
  | "region-range"
  | "chart-annotation-range"
  | "chart-tone-range"
  | "unordered-options"
  | "absent-term"
  | "uncited-source"
  | "misplaced-cite"
  | "claim-without-how"
  | "unobserved-without-how"

describe("本番の表で数えるだけの条", () => {
  it("補正して通す4条（範囲・注記・色・並び）は、補正した report を描き、後ろに条の名前を記録する", () => {
    const review = createReportReview(noPlan)
    const unordered = reportDraft({
      conclusion: "架空の結論。",
      sections: [
        {
          heading: "",
          blocks: [
            {
              kind: "options",
              title: "架空の比較",
              items: [
                { name: "架空A", verdict: "reject", reason: "架空の理由。" },
                { name: "架空B", verdict: "adopt", reason: "架空の理由。" },
              ],
              fold: "",
              aside: "",
            },
          ],
        },
      ],
    })

    expect(review.judge(unordered)).toEqual({ kind: "accepted" })
    review.pass(
      reportEvent({
        toolUseId: "toolu_r1",
        conclusion: unordered.conclusion,
        components: unordered.components,
      }),
    )
    const passed = review.pass({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_r1"),
      content: "ok",
      isError: false,
    })

    const drawn = passed[0]
    expect(drawn).toMatchObject({ kind: "report" })
    expect(JSON.stringify(drawn)).toMatch(/架空B.*架空A/)
    expect(passed.at(-1)).toMatchObject({ kind: "report-counted", reasons: ["unordered-options"] })
  })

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

  it("用語・出典・出典の印の3条は、補正した report を描き、後ろに条の名前を記録する", () => {
    const review = createReportReview(noPlan)
    const base = reportDraft({
      conclusion: "架空の結論{{cite: s1}}。",
      sections: [
        { heading: "", blocks: [{ kind: "text", text: "架空の文。", fold: "", aside: "" }] },
      ],
    })
    const components = base.components.map((part) =>
      part.component === "Report"
        ? {
            ...part,
            terms: [{ term: "無い語", note: "架空の注。" }],
            sources: [{ id: "s1", title: "架空の出典", url: "https://example.com/a" }],
          }
        : part,
    )

    expect(review.judge({ ...base, components })).toEqual({ kind: "accepted" })
    review.pass(reportEvent({ toolUseId: "toolu_r2", conclusion: base.conclusion, components }))
    const passed = review.pass({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_r2"),
      content: "ok",
      isError: false,
    })

    const drawn = passed[0]
    expect(drawn).toMatchObject({ kind: "report", conclusion: "架空の結論。" })
    expect(JSON.stringify(drawn)).not.toMatch(/無い語|架空の出典/)
    expect(passed.at(-1)).toMatchObject({
      kind: "report-counted",
      reasons: expect.arrayContaining(["absent-term", "uncited-source", "misplaced-cite"]),
    })
  })

  it("確かめ方の欠け（Claims の項目・unobserved の行）は差し戻さず通し、後ろに条の名前を記録する", () => {
    const review = createReportReview(noPlan)
    const base = reportDraft({
      conclusion: "架空の結論。",
      sections: [
        {
          heading: "",
          blocks: [
            {
              kind: "claims",
              items: [
                {
                  claim: "架空の主張",
                  certainty: "inferred",
                  basis: "架空の根拠",
                  howToVerify: "",
                  question: "",
                  source: "",
                },
              ],
              fold: "",
              aside: "",
            },
          ],
        },
      ],
    })
    const checks = [
      {
        status: "unobserved" as const,
        label: "架空の確認",
        figure: "",
        command: "",
        detail: "",
        howToVerify: "",
      },
    ]
    const draft = { ...base, checks }

    expect(review.judge(draft)).toEqual({ kind: "accepted" })
    review.pass(
      reportEvent({
        toolUseId: "toolu_c3",
        conclusion: draft.conclusion,
        components: draft.components,
        favor: draft.favor,
        checks,
        workPlanClosing: draft.workPlanClosing,
      }),
    )
    const passed = review.pass({
      kind: "tool-finished",
      toolUseId: checkedToolUseId("toolu_c3"),
      content: "ok",
      isError: false,
    })

    expect(passed.at(-1)).toMatchObject({
      kind: "report-counted",
      reasons: expect.arrayContaining(["claim-without-how", "unobserved-without-how"]),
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
