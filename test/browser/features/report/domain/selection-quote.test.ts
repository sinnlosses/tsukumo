import { describe, expect, it } from "vitest"

import { quoteOf } from "../../../../../src/browser/features/report/domain/selection-quote.ts"

describe("選んだ字を引用に整える", () => {
  it.each([
    ["1行は頭に > を付ける", "架空の一文", "> 架空の一文"],
    ["複数行は行ごとに > を付け、空行にも付ける", "一行目\n\n三行目", "> 一行目\n> \n> 三行目"],
    ["300字ちょうどは切らない", "あ".repeat(300), `> ${"あ".repeat(300)}`],
    ["301字は300字で切って末尾に … を付ける", "あ".repeat(301), `> ${"あ".repeat(300)}…`],
    [
      "改行をまたいで切っても各行に > が付く",
      `${"あ".repeat(298)}\nいう`,
      `> ${"あ".repeat(298)}\n> い…`,
    ],
    ["前後の空白と改行は引用に入れない", "\n架空の段落\n\n", "> 架空の段落"],
    ["空の選択は空文字", "", ""],
  ])("%s", (_, text, quote) => {
    expect(quoteOf(text)).toBe(quote)
  })
})
