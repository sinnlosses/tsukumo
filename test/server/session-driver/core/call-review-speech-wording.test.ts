import { describe, expect, it } from "vitest"

import {
  type CallReview,
  createCallReview,
} from "../../../../src/server/session-driver/core/call-review.ts"
import type { SpeechCall } from "../../../../src/server/session-driver/core/speech-review.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { checkedUserPlainWord } from "../../../fixture/user-plain-word.ts"

const speakCalled = (toolUseId: string, text: string): SessionEvent => ({
  kind: "speak-called",
  toolUseId: checkedToolUseId(toolUseId),
  speech: { kind: "speech", text, expression: "default" },
})
const finished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の差し戻し" : "ok",
  isError,
})

/** handler の判定から結果まで、駆動と同じ順に流す。`pass` が流したイベントを返す。 */
function speak(review: CallReview, toolUseId: string, call: SpeechCall): readonly SessionEvent[] {
  const verdict = review.judgeSpeech(call)
  return [
    ...review.pass(speakCalled(toolUseId, call.text)),
    ...review.pass(finished(toolUseId, verdict.kind === "rejected")),
  ]
}

/** 委譲先のフェーズの範囲（1〜2）がある `CallReview`。 */
function rangedReview(): CallReview {
  const review = createCallReview()
  review.pass(requestEvent())
  review.judgeWorkPlan({
    phases: ["架空の計画", "架空の実装A", "架空の実装B", "架空のレビュー"],
    current: 0,
    delegatedRange: { first: 1, count: 2 },
  })
  return review
}

const PLAIN_WORD_REJECTED = {
  kind: "speech-rejected",
  reason: "plain-word",
  plainWordSpellings: ["再演"],
} as const

describe("CallReview のセリフの言い換え表の検査", () => {
  it("地の文に登録語があるセリフは、語と言い換え先を示して差し戻す", () => {
    expect(createCallReview().judgeSpeech({ text: "架空のセリフで再演する" })).toEqual({
      kind: "rejected",
      text: expect.stringContaining("「再演」は「タスクの再試」"),
    })
  })

  it("登録語が無いセリフと、コードの中だけにあるセリフは通す", () => {
    const review = createCallReview()

    expect(review.judgeSpeech({ text: "架空のセリフ" })).toEqual({ kind: "accepted" })
    expect(review.judgeSpeech({ text: "架空の `再演` のセリフ" })).toEqual({ kind: "accepted" })
  })

  it("差し戻し文はセリフの文面を写さない", () => {
    const verdict = createCallReview().judgeSpeech({ text: "架空の独自の文面と節点" })

    expect(verdict.kind === "rejected" ? verdict.text : "").not.toContain("独自の文面")
  })
})

describe("CallReview のセリフの語彙の差し戻しの記録", () => {
  it.each([
    ["言い換え表の語", "架空のセリフで再演する", PLAIN_WORD_REJECTED],
    [
      "欄の名前",
      "架空のセリフと workDone",
      { kind: "speech-rejected", reason: "field-name-in-speech", plainWordSpellings: [] },
    ],
    [
      "日本語でない漢字",
      "架空のセリフ见",
      { kind: "speech-rejected", reason: "foreign-kanji", plainWordSpellings: [] },
    ],
  ])("%sで差し戻した speak は、結果の直後に理由の記録を1件出す", (_name, text, recorded) => {
    expect(speak(createCallReview(), "toolu_s1", { text })).toEqual([
      finished("toolu_s1", true),
      recorded,
    ])
  })

  it("差し戻しの記録はセリフの文面を写さない", () => {
    const passed = speak(createCallReview(), "toolu_s1", { text: "架空の独自の文面で再演する" })

    expect(passed).toContainEqual(PLAIN_WORD_REJECTED)
    expect(JSON.stringify(passed)).not.toContain("独自の文面")
  })

  it("直して呼び直すたびに1件ずつ出し、通した呼び直しでは出さない", () => {
    const review = createCallReview()
    const passed = [
      ...speak(review, "toolu_s1", { text: "架空のセリフで再演する" }),
      ...speak(review, "toolu_s2", { text: "架空のセリフ见" }),
      ...speak(review, "toolu_s3", { text: "架空のセリフ" }),
    ]

    expect(passed.filter((event) => event.kind === "speech-rejected")).toEqual([
      PLAIN_WORD_REJECTED,
      { kind: "speech-rejected", reason: "foreign-kanji", plainWordSpellings: [] },
    ])
  })

  it("語彙より先の理由（範囲の外のフェーズの番号・新しい事実なし）で差し戻した speak は、語彙の記録でなく関所の記録を出す", () => {
    const refused = (reason: string) => ({
      kind: "gate-refused",
      source: "speak",
      reason,
      role: "main",
      mode: "reject",
    })
    const ranged = rangedReview()
    ranged.judgeSpeech({ text: "架空のサブエージェントの再演" })

    expect(speak(ranged, "toolu_s1", { text: "架空のセリフで再演する", phase: 3 })).toEqual([
      finished("toolu_s1", true),
      refused("phase-mention"),
    ])

    const spoken = createCallReview()
    speak(spoken, "toolu_s1", { text: "架空のセリフ" })

    expect(speak(spoken, "toolu_s2", { text: "架空のセリフで再演する" })).toEqual([
      finished("toolu_s2", true),
      refused("nothing-new"),
    ])
  })

  it("判定を経ずに isError で返った speak は、記録を出さない", () => {
    const review = createCallReview()
    review.pass(speakCalled("toolu_s1", "架空のセリフで再演する"))

    expect(review.pass(finished("toolu_s1", true))).toEqual([finished("toolu_s1", true)])
  })
})

describe("CallReview のセリフの計測の段階の語の記録", () => {
  it("計測の段階の語だけを含む speak は通し、結果の直後に項目名の記録を1件出す", () => {
    const text = "架空の札を確かめた"

    expect(speak(createCallReview(), "toolu_s1", { text })).toEqual([
      { kind: "speech", text, expression: "default" },
      { kind: "speak-drawn" },
      finished("toolu_s1", false),
      { kind: "speech-counted", measuredWordSpellings: ["確かめる", "札"] },
    ])
  })

  it("計測の記録はセリフの文面を写さない", () => {
    const passed = speak(createCallReview(), "toolu_s1", { text: "架空の独自の文面の札" })

    expect(passed.filter((event) => event.kind === "speech-counted")).toEqual([
      { kind: "speech-counted", measuredWordSpellings: ["札"] },
    ])
    expect(JSON.stringify(passed.filter((event) => event.kind === "speech-counted"))).not.toContain(
      "独自の文面",
    )
  })

  it("計測の段階の語が無い speak と、差し戻した speak は計測の記録を出さない", () => {
    const review = createCallReview()
    const passed = [
      ...speak(review, "toolu_s1", { text: "架空の札で再演する" }),
      ...speak(review, "toolu_s2", { text: "架空のセリフ" }),
    ]

    expect(passed.filter((event) => event.kind === "speech-counted")).toEqual([])
    expect(passed).toContainEqual(PLAIN_WORD_REJECTED)
  })

  it("利用者が登録した語を含む speak は通し、記録に項目名を入れる", () => {
    const review = createCallReview(() => [checkedUserPlainWord("架空語彙")])
    const text = "架空語彙のセリフ"

    expect(speak(review, "toolu_s1", { text })).toEqual([
      { kind: "speech", text, expression: "default" },
      { kind: "speak-drawn" },
      finished("toolu_s1", false),
      { kind: "speech-counted", measuredWordSpellings: ["架空語彙"] },
    ])
  })
})
