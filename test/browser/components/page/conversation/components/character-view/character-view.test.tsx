import { cleanup } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { SessionRecord } from "../../../../../../../src/shared/session/session-record.ts"
import type { SessionState } from "../../../../../../../src/shared/session/session-state.ts"
import {
  FIXTURE_CHARACTER,
  renderCharacterView,
  speech,
  WRITTEN_REACTIONS,
} from "../../../../../../fixture/character-view.tsx"
import { characterInfo, shownPortraits } from "../../../../../../fixture/character.ts"
import {
  reactionRecord,
  requestRecord,
  speechRecord,
} from "../../../../../../fixture/session-record.ts"

const CHARACTER_WITH_THINKING: NonNullable<SessionState["character"]> = {
  ...FIXTURE_CHARACTER,
  ...shownPortraits({ default: "/character/default.png", thinking: "/character/thinking.png" }),
}

/** 迎えの挨拶が書けた姿。 */
const WRITTEN_GREETING: SessionState["welcomeGreeting"] = {
  kind: "written",
  greeting: {
    withCard: "架空の挨拶 {札}",
    withoutCard: "架空の挨拶",
    expression: "default",
  },
}

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

/** 通し番号 0 / 1 の2ターン分の記録（0 が過去、1 が今回）。 */
const TWO_TURN_RECORDS: readonly SessionRecord[] = [
  requestRecord({ text: "1つ目の依頼" }),
  speechRecord({ text: "1つ目のセリフA", expression: "proud" }),
  speechRecord({ text: "1つ目のセリフB", expression: "flustered" }),
  requestRecord({ turnId: 1, text: "2つ目の依頼" }),
  speechRecord({ text: "2つ目のセリフ", expression: "default" }),
]

describe("CharacterView", () => {
  it("(3) 立ち絵の URL が無い（character が undefined）ときも落ちず、立ち絵を出さない", () => {
    expect(() =>
      renderCharacterView({ character: undefined, speeches: [speech("やあ、調子はどう？")] }),
    ).not.toThrow()

    expect(document.querySelector(".portrait")).toBeNull()
  })

  it("(3) セリフが1件も無い過去のターンでも壊れず、既定の表情になる", () => {
    const records: readonly SessionRecord[] = [
      requestRecord({ text: "1つ目の依頼" }),
      requestRecord({ turnId: 1, text: "2つ目の依頼" }),
      speechRecord({ text: "2つ目のセリフ" }),
    ]

    expect(() =>
      renderCharacterView(
        {
          records,
          speeches: [],
          turn: { kind: "running", startedAt: 0 },
          character: CHARACTER_WITH_THINKING,
          welcomeGreeting: WRITTEN_GREETING,
        },
        0,
      ),
    ).not.toThrow()

    expect(document.querySelector(".portrait")?.getAttribute("data-expression")).toBe("default")
  })

  it("今のターンで反応を出しているあいだは、反応の行の表情になる", () => {
    renderCharacterView({
      records: [requestRecord({ text: "架空の依頼" })],
      speeches: [],
      turn: { kind: "running", startedAt: 0 },
      apiTrouble: {
        kind: "retrying",
        at: 0,
        attempt: 1,
        maxRetries: 3,
        retryDelayMs: 1000,
        errorStatus: undefined,
        error: "unknown",
      },
      nextTurnId: 1,
      character: CHARACTER_WITH_THINKING,
      writtenReactions: WRITTEN_REACTIONS,
    })

    expect(document.querySelector(".portrait")?.getAttribute("data-expression")).toBe("thinking")
  })

  it("過去のターンでは、そのターンの最後のセリフの表情になる", () => {
    renderCharacterView(
      {
        records: TWO_TURN_RECORDS,
        speeches: [speech("2つ目のセリフ")],
        speechExpression: "default",
        character: {
          ...FIXTURE_CHARACTER,
          expressions: [
            { name: "default", role: "通常", label: "通常" },
            { name: "flustered", role: "慌て", label: "あわてた" },
          ],
          ...shownPortraits({
            default: "/character/default.png",
            flustered: "/character/flustered.png",
          }),
        },
      },
      0,
    )

    expect(document.querySelector(".portrait")?.getAttribute("data-expression")).toBe("flustered")
    expect(document.querySelector(".portrait-image")?.getAttribute("src")).toBe(
      "/character/flustered.png",
    )
  })

  it("過去のターンが登録した反応で終わっていれば、その反応の表情になる", () => {
    renderCharacterView(
      {
        records: [
          requestRecord({ text: "1つ目の依頼" }),
          speechRecord({ text: "1つ目のセリフ", expression: "default" }),
          reactionRecord({ reaction: "failed", text: "架空の失敗の反応", expression: "sad" }),
          requestRecord({ turnId: 1, text: "2つ目の依頼" }),
          speechRecord({ text: "2つ目のセリフ" }),
        ],
        speeches: [speech("2つ目のセリフ")],
        character: {
          ...FIXTURE_CHARACTER,
          expressions: [
            { name: "default", role: "通常", label: "通常" },
            { name: "sad", role: "悲しみ", label: "しょんぼり" },
          ],
          ...shownPortraits({ default: "/character/default.png", sad: "/character/sad.png" }),
        },
      },
      0,
    )

    expect(document.querySelector(".portrait")?.getAttribute("data-expression")).toBe("sad")
  })
})

// 狭い画面の段（広い画面では CSS が消す。ここでは DOM の出し分けだけを見る）。
// 吹き出しの中身（声の1件）はメインビューが席へ描くので、メインビューのテストが持つ。
describe("CharacterView（狭い画面の立ち絵と顔）", () => {
  it("立ち絵の素材があれば立ち絵の箱と顔の口を両方描き（出し分けは CSS）、無いときは顔の1枚だけを描く", () => {
    renderCharacterView({ speeches: [speech("架空のセリフ")], character: CHARACTER_WITH_THINKING })
    expect(document.querySelector(".phone-balloon [data-expression]")).not.toBeNull()
    expect(document.querySelector("[data-phone-figure]")).not.toBeNull()
    expect(document.querySelector("[data-phone-face]")).not.toBeNull()

    cleanup()
    renderCharacterView({
      speeches: [speech("架空のセリフ")],
      character: characterInfo({ face: "/character/face.png" }),
    })
    expect(document.querySelector(".phone-balloon [data-expression]")).toBeNull()
    expect(document.querySelector("[data-phone-figure]")).toBeNull()
    expect(document.querySelector(".phone-balloon-face")?.getAttribute("src")).toBe(
      "/character/face.png",
    )
  })
})
