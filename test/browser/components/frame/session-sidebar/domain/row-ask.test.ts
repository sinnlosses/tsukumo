import { describe, expect, it } from "vitest"

import { rowAskOf } from "../../../../../../src/browser/components/frame/session-sidebar/domain/row-ask.ts"
import type { SessionOverviewInquiry } from "../../../../../../src/shared/session/session-overview.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"

type QuestionInquiry = Extract<SessionOverviewInquiry, { readonly kind: "question" }>
type OverviewQuestion = QuestionInquiry["questions"][number]

function askOf(inquiry: SessionOverviewInquiry) {
  return rowAskOf(fakeSessionOverview(1, { status: "awaiting-answer", inquiries: [inquiry] }))
}

function questionAskOf(questions: readonly Partial<OverviewQuestion>[]) {
  return askOf({
    kind: "question",
    id: "ask-1",
    askedAt: 0,
    questions: questions.map((question) => ({
      text: "架空の質問",
      multiSelect: false,
      optionLabels: ["A案", "B案"],
      hasIrreversibleOption: false,
      ...question,
    })),
  })
}

describe("rowAskOf", () => {
  it("すべての問いが単一選択で、戻せない選択肢が無い質問だけ、行の中で答えられる", () => {
    expect(questionAskOf([{}, {}])).toMatchObject({ inline: true })
    expect(questionAskOf([{}, { multiSelect: true }])).toMatchObject({ inline: false })
    expect(questionAskOf([{}, { hasIrreversibleOption: true }])).toMatchObject({ inline: false })
    expect(questionAskOf([{ optionLabels: ["その他"] }])).toMatchObject({ inline: false })
  })

  it("選択肢は会話の画面のカードと同じ並びと番号にし、おすすめの印を字から外す", () => {
    expect(
      questionAskOf([{ optionLabels: ["C案", "その他", "A案", "B案（推奨）"] }]),
    ).toMatchObject({
      steps: [
        {
          options: [
            { number: 1, label: "B案（推奨）", text: "B案", recommended: true },
            { number: 2, label: "A案", text: "A案", recommended: false },
            { number: 3, label: "C案", text: "C案", recommended: false },
          ],
        },
      ],
    })
  })

  it("許可の要求は対象を、自動判定の拒否は理由を持ち、答えるラベルを分ける", () => {
    expect(
      askOf({ kind: "permission", id: "p", askedAt: 0, toolName: "Bash", target: "echo 架空" }),
    ).toMatchObject({ heading: "Bash", target: "echo 架空", labels: ["許可", "拒否"] })
    expect(
      askOf({ kind: "denial", id: "d", askedAt: 0, toolName: "Bash", reason: "架空の理由" }),
    ).toMatchObject({ target: "", reason: "架空の理由", labels: ["一度だけ許可", "断る"] })
  })

  it("答え待ちが無く失敗で止まった件は、止まった理由を持つ", () => {
    const failure = { kind: "max-turns" } as const
    expect(rowAskOf(fakeSessionOverview(1, { status: "failed", failure }))).toEqual({
      kind: "failure",
      reason: "往復の上限に当たった",
    })
    expect(rowAskOf(fakeSessionOverview(1, { status: "working" }))).toEqual({ kind: "none" })
  })
})
