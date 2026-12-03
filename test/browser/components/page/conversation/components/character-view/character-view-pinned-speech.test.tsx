import { act, cleanup } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useViewedSpeech } from "../../../../../../../src/browser/components/page/conversation/stores/viewed-speech.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import {
  FIXTURE_CHARACTER,
  renderCharacterView,
  speech,
  WRITTEN_REACTIONS,
} from "../../../../../../fixture/character-view.tsx"
import { shownPortraits } from "../../../../../../fixture/character.ts"
import { requestRecord, speechRecord } from "../../../../../../fixture/session-record.ts"
import { putState } from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

// 留める操作は流れの行と声の器の行が持つので、ここは留めた状態（`useViewedSpeech`）から立ち絵の表情が決まることだけを見る。
describe("CharacterView（留めたセリフの表情）", () => {
  const CHARACTER_WITH_PROUD: NonNullable<SessionState["character"]> = {
    ...FIXTURE_CHARACTER,
    expressions: [
      { name: "default", role: "通常", label: "通常" },
      { name: "proud", role: "得意気", label: "得意げ" },
    ],
    ...shownPortraits({
      default: "/character/default.png",
      proud: "/character/proud.png",
    }),
  }

  /** 今のターンに、表情の違うセリフを2件並べた状態。 */
  function twoSpeechState(): Partial<SessionState> {
    return {
      records: [
        requestRecord({ text: "架空の依頼", turnId: 0 }),
        speechRecord({ text: "1つ目のセリフ", expression: "default" }),
        speechRecord({ text: "2つ目のセリフ", expression: "proud" }),
      ],
      speeches: [speech("1つ目のセリフ", "default"), speech("2つ目のセリフ", "proud")],
      speechExpression: "proud",
      speechCalledInTurn: true,
      character: CHARACTER_WITH_PROUD,
    }
  }

  const portraitExpression = (): string | null | undefined =>
    document.querySelector(".portrait")?.getAttribute("data-expression")

  it("何も留めていなければ立ち絵は最新のセリフの表情に従う", () => {
    renderCharacterView(twoSpeechState())

    expect(portraitExpression()).toBe("proud")
  })

  it("何も留めていないあいだ、新しいセリフが届くたびに立ち絵は最新のセリフの表情へ替わる", () => {
    renderCharacterView(twoSpeechState())
    expect(portraitExpression()).toBe("proud")

    act(() => {
      putState({
        ...INITIAL_SESSION_STATE,
        ...twoSpeechState(),
        speeches: [
          speech("1つ目のセリフ", "default"),
          speech("2つ目のセリフ", "proud"),
          speech("3つ目のセリフ", "default"),
        ],
        speechExpression: "default",
      })
    })

    expect(portraitExpression()).toBe("default")
  })

  it("反応を出しているときも、セリフを留めればそのセリフの表情が勝つ", () => {
    renderCharacterView({
      ...twoSpeechState(),
      turn: {
        kind: "finished",
        startedAt: 0,
        finishedAt: 1,
        ending: { kind: "failed", failure: { kind: "execution-error" } },
      },
      character: CHARACTER_WITH_PROUD,
      writtenReactions: WRITTEN_REACTIONS,
    })
    expect(portraitExpression()).toBe("sad")

    act(() => {
      useViewedSpeech.getState().toggle(0, 0)
    })

    expect(portraitExpression()).toBe("default")
  })
})
