import { describe, expect, it } from "vitest"

import {
  isWelcomeGreetingLine,
  NO_WELCOME_HEAD,
  type WelcomeGreeting,
  welcomeGreetingLine,
  welcomeRemainingLine,
} from "../../../src/shared/recommendation/welcome-greeting.ts"

const GREETING = {
  withCard: "架空の挨拶、{札} からどう？",
  withoutCard: "架空の挨拶だけ",
  expression: "curious",
} as const satisfies WelcomeGreeting

const RESUMED = {
  ...GREETING,
  withRemaining: "架空のおかえり、「{残り}」が待ってる",
} as const satisfies WelcomeGreeting

/** 差し込む残りの上限（コードポイント）。 */
const REMAINING_LIMIT = 40

describe("welcomeRemainingLine", () => {
  it("前後の空白と末尾の句点1つを落とした残りを、差し込み口へ挨拶の表情で差し込む", () => {
    expect(welcomeRemainingLine(RESUMED, "  架空の残りの作業。 ")).toEqual({
      kind: "line",
      line: { text: "架空のおかえり、「架空の残りの作業」が待ってる", expression: "curious" },
    })
  })

  it.each([
    ["改行を含む空白の並びは空白1つに畳む", "架空の\n  残り", "架空の 残り"],
    ["句点は末尾の1つだけ落とす", "架空の残り。。", "架空の残り。"],
    ["置き換えの記号もそのまま差し込む", "架空の$&残り", "架空の$&残り"],
    ["上限ちょうどは切らない", "あ".repeat(REMAINING_LIMIT), "あ".repeat(REMAINING_LIMIT)],
    [
      "上限を超えたら上限で切って「…」を足す",
      "あ".repeat(REMAINING_LIMIT + 1),
      `${"あ".repeat(REMAINING_LIMIT)}…`,
    ],
  ])("%s", (_, remaining, inserted) => {
    expect(welcomeRemainingLine(RESUMED, remaining)).toMatchObject({
      line: { text: `架空のおかえり、「${inserted}」が待ってる` },
    })
  })

  it("整えた残りが空になるときと、挨拶が差し込み口のある文を持たないときは組まない", () => {
    expect(welcomeRemainingLine(RESUMED, " 。 ")).toEqual({ kind: "none" })
    expect(welcomeRemainingLine(GREETING, "架空の残り")).toEqual({ kind: "none" })
  })
})

describe("isWelcomeGreetingLine", () => {
  it("welcomeGreetingLine が組んだ文は、札ありも札なしも組める文とみなす", () => {
    expect(
      isWelcomeGreetingLine(GREETING, welcomeGreetingLine(GREETING, { kind: "card", name: "T-1" })),
    ).toBe(true)
    expect(isWelcomeGreetingLine(GREETING, welcomeGreetingLine(GREETING, NO_WELCOME_HEAD))).toBe(
      true,
    )
  })

  it.each([
    ["札の名前が空の文", "架空の挨拶、 からどう？"],
    ["差し込み口の前が違う文", "別の挨拶、T-1 からどう？"],
    ["差し込み口の後ろが違う文", "架空の挨拶、T-1 からどう"],
    ["どちらでもない文", "架空の別の文"],
  ])("%sは組めない", (_, text) => {
    expect(isWelcomeGreetingLine(GREETING, { text, expression: "curious" })).toBe(false)
  })

  it("表情が挨拶のものと違えば、文が合っていても組めない", () => {
    expect(isWelcomeGreetingLine(GREETING, { text: "架空の挨拶だけ", expression: "sad" })).toBe(
      false,
    )
  })
})
