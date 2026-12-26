// 選んでいないセッションの行の吹き出しに、セリフのほかに出すもの（答え待ちの問い・止まった理由）と、行の中で答えられるかの判定。
// 答え待ちが2件以上あるときは、会話の画面のカードと同じく列の先頭だけを出す。

import {
  FREE_TEXT_OPTION_LABEL,
  isRecommendedLabel,
  sortQuestionOptions,
  withoutRecommendedMark,
} from "../../../../../shared/session-driver/question.ts"
import type {
  SessionOverview,
  SessionOverviewInquiry,
} from "../../../../../shared/session/session-overview.ts"
import {
  type AllowOrDenyLabels,
  DENIAL_LABELS,
  PERMISSION_LABELS,
} from "../../../../domain/allow-or-deny-label.ts"
import { turnFailureLabel } from "../../../../domain/turn-failure-label.ts"

export type RowAsk =
  | { readonly kind: "none" }
  | { readonly kind: "failure"; readonly reason: string }
  | {
      readonly kind: "allow-or-deny"
      readonly id: string
      readonly heading: string
      /** 呼び出しの対象の1行。無ければ空。 */
      readonly target: string
      /** 自動判定が止めた理由。無ければ空。 */
      readonly reason: string
      readonly labels: AllowOrDenyLabels
    }
  | RowAskQuestion

/** 質問の答え待ち。`inline` が偽なら、会話の画面のカードでだけ答えられる。 */
export type RowAskQuestion = {
  readonly kind: "question"
  readonly id: string
  readonly steps: readonly RowAskStep[]
  readonly inline: boolean
}

export type RowAskStep = {
  readonly text: string
  readonly options: readonly RowAskOption[]
}

/** `label` は送る元のラベル、`text` は画面に出す字。並びと番号は会話の画面のカードと同じ。 */
export type RowAskOption = {
  readonly number: number
  readonly label: string
  readonly text: string
  readonly recommended: boolean
}

export function rowAskOf({ inquiries, status, failure }: SessionOverview): RowAsk {
  const [inquiry] = inquiries
  if (inquiry !== undefined) {
    return askOfInquiry(inquiry)
  }
  return status === "failed" && failure !== undefined
    ? { kind: "failure", reason: turnFailureLabel(failure) }
    : { kind: "none" }
}

function askOfInquiry(inquiry: SessionOverviewInquiry): RowAsk {
  switch (inquiry.kind) {
    case "permission":
      return {
        kind: "allow-or-deny",
        id: inquiry.id,
        heading: inquiry.toolName,
        target: inquiry.target,
        reason: "",
        labels: PERMISSION_LABELS,
      }
    case "denial":
      return {
        kind: "allow-or-deny",
        id: inquiry.id,
        heading: `自動判定が止めた ${inquiry.toolName}`,
        target: "",
        reason: inquiry.reason,
        labels: DENIAL_LABELS,
      }
    case "question": {
      const steps = inquiry.questions.map(({ text, optionLabels }) => ({
        text,
        options: optionsOf(optionLabels),
      }))
      return {
        kind: "question",
        id: inquiry.id,
        steps,
        inline:
          inquiry.questions.every(
            (question) => !question.multiSelect && !question.hasIrreversibleOption,
          ) && steps.every((step) => step.options.length > 0),
      }
    }
  }
}

function optionsOf(labels: readonly string[]): readonly RowAskOption[] {
  return sortQuestionOptions(labels.map((label) => ({ label })))
    .filter(({ label }) => label !== FREE_TEXT_OPTION_LABEL)
    .map(({ label }, index) => ({
      number: index + 1,
      label,
      text: withoutRecommendedMark(label),
      recommended: isRecommendedLabel(label),
    }))
}
