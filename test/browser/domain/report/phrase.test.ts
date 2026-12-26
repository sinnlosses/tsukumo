import { describe, expect, it } from "vitest"

import { phrasePiecesOf, phrasesOf } from "../../../../src/browser/domain/report/phrase.ts"

describe("文節の塊", () => {
  it("辞書が割る漢語は1字の側をつなぐ", () => {
    expect(phrasesOf("約物と丸括弧の担当者")).toEqual(["約物と", "丸括弧の", "担当者"])
  })

  it("数と単位は後ろの助詞ごと1つの塊にする", () => {
    expect(phrasesOf("件数は 1,234 件の取り込み")).toEqual([
      "件数は",
      " ",
      "1,234 件の",
      "取り込み",
    ])
  })

  it("辞書が割る複合動詞はつなぐ", () => {
    expect(phrasesOf("架空の列を繋ぎ直す")).toEqual(["架空の", "列を", "繋ぎ直す"])
  })

  it.each([
    ["2つ目の案", ["2つ目の", "案"]],
    ["1つ目の案", ["1つ目の", "案"]],
    ["一つ目の案", ["一つ目の", "案"]],
    ["第2章の例", ["第2章の", "例"]],
    ["並べ替えの順", ["並べ替えの", "順"]],
    ["名前その一", ["名前その一"]],
    ["値を調べ直す", ["値を", "調べ直す"]],
    ["植え替えと見比べ方", ["植え替えと", "見比べ方"]],
  ])("「%s」は語の中で割らない", (text, phrases) => {
    expect(phrasesOf(text)).toEqual(phrases)
  })

  it("描く並びは、空白の無い塊の境目だけに折り目を置く", () => {
    expect(phrasePiecesOf("架空の件数は 12 件。")).toEqual([
      { kind: "text", value: "架空の" },
      { kind: "break" },
      { kind: "text", value: "件数は " },
      { kind: "keep", value: "12 件" },
      { kind: "text", value: "。" },
    ])
  })
})
