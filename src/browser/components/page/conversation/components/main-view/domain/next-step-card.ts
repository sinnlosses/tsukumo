// 次の一手（`NextStep`）を、区画「次の一手」のカードに開く。

import type { NextStep } from "../../../../../../features/report/next-step.ts"

/**
 * `draft` は押すと入力欄に足す文を持つカード。`alternative` は押すと案のカードを開くカードで、文を持たない。
 * `head` はカードの頭の種類の語。`label`・`note` はカードの主の字と添え書き（添え書きが無ければ空）。
 */
export type NextStepCard =
  | {
      readonly kind: "draft"
      readonly key: string
      readonly head: string
      readonly label: string
      readonly note: string
      readonly draft: string
      /** カードの顔の横に出す理由の1文。書き手の勧めだけが持つ。 */
      readonly reason?: string
    }
  | {
      readonly kind: "alternative"
      readonly key: string
      readonly head: string
      readonly options: readonly DraftCard[]
    }

type DraftCard = Extract<NextStepCard, { readonly kind: "draft" }>

/** 並びの順は `steps` のまま。 */
export function nextStepCardsOf(steps: readonly NextStep[]): readonly NextStepCard[] {
  return steps.map((step): NextStepCard => {
    if (step.kind === "alternative") {
      return {
        kind: "alternative",
        key: step.kind,
        head: step.kindLabel,
        options: step.alternatives.map((option) => ({
          kind: "draft",
          key: `option:${option.name}`,
          head: option.name,
          label: option.draft,
          note: "",
          draft: option.draft,
        })),
      }
    }
    return {
      kind: "draft",
      key: cardKeyOf(step),
      head: step.kindLabel,
      label: step.label,
      note: step.note,
      draft: step.draft,
      ...(step.kind === "suggestion" && step.reason !== undefined ? { reason: step.reason } : {}),
    }
  })
}

/**
 * 区画に出すカード。`more` が偽なら先頭の `TOP_CARD_COUNT` 件、真なら全部。
 * `choosing` なら、別の案のカードの直後に案のカードを挟む。
 * `hiddenCount` は先頭の外の件数で、案のカードは数えない。
 */
export function shownNextStepCards(
  cards: readonly NextStepCard[],
  view: { readonly more: boolean; readonly choosing: boolean },
): { readonly shown: readonly NextStepCard[]; readonly hiddenCount: number } {
  const listed = view.more ? cards : cards.slice(0, TOP_CARD_COUNT)
  return {
    shown: listed.flatMap((card) =>
      card.kind === "alternative" && view.choosing ? [card, ...card.options] : [card],
    ),
    hiddenCount: Math.max(cards.length - TOP_CARD_COUNT, 0),
  }
}

/** 下書きにその文が入っているか（カードの「入れた」の印）。 */
export function draftHolds(draftText: string, draft: string): boolean {
  return draft !== "" && draftText.includes(draft)
}

const TOP_CARD_COUNT = 3

/** カードの鍵。種類ごとに1つのカードは種類、複数になりうるカードは種類に中身を添える。 */
function cardKeyOf(step: Exclude<NextStep, { readonly kind: "alternative" }>): string {
  switch (step.kind) {
    case "next-task":
      return `next-task:${step.taskId}`
    case "suggestion":
      return `suggestion:${step.draft}`
    default:
      return step.kind
  }
}
