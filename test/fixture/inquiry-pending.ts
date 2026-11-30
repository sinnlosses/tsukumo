import type { StampedPendingAsk } from "../../src/shared/session-driver/pending-ask.ts"
import type { Question, QuestionOption } from "../../src/shared/session-driver/question.ts"

/** お伺いのテストが組む、架空の選択肢・質問・答え待ち。 */

export function option(label: string, extra: Partial<QuestionOption> = {}): QuestionOption {
  return { label, description: `架空の説明（${label}）`, preview: undefined, ...extra }
}

export function question(overrides: Partial<Question> = {}): Question {
  return {
    header: "架空の選択",
    text: "架空の質問",
    multiSelect: false,
    options: [option("A案"), option("B案")],
    ...overrides,
  }
}

export function questionPending(questions: readonly Question[]): StampedPendingAsk {
  return {
    kind: "question",
    id: "ask-1",
    questions,
    briefs: [],
    imageSizes: [],
    unshelvedImages: [],
    askedAt: 0,
  }
}
