import { describe, expect, it } from "vitest"

import { sendableText } from "../../../../../../src/browser/components/page/conversation/domain/sendable-text.ts"

describe("sendableText", () => {
  it.each([
    ["空文字", ""],
    ["ゼロ幅スペース", "\u{200B}"],
    ["ゼロ幅非接合子", "\u{200C}\u{200C}"],
    ["ゼロ幅接合子", "\u{200D}"],
    ["単語結合子", "\u{2060}"],
    ["ゼロ幅文字と空白・改行の混在", " \u{200B}\n\t\u{2060} \u{200D}\n"],
    ["BOM と全角空白", "\u{FEFF}\u{3000}\u{3000}"],
  ])("%s だけなら送れない", (_, text) => {
    expect(sendableText(text)).toBeUndefined()
  })

  it("先頭の空行を落とし、1行目の字下げと2行目以降の字下げは残す", () => {
    expect(sendableText("\n \u{200B}\n    架空のコード\n        return 1\n\n")).toBe(
      "    架空のコード\n        return 1",
    )
  })

  it("末尾は空行と最後の行の行末の空白・ゼロ幅文字を落とし、途中の空行と行末の空白には触れない", () => {
    expect(sendableText("架空の1行目  \n\n架空の3行目 \u{200B}\u{3000}\n \n")).toBe(
      "架空の1行目  \n\n架空の3行目",
    )
  })

  it.each([
    ["右から左への上書き", "\u{202E}"],
    ["片割れサロゲート", "\u{D800}"],
    ["結合文字だけ", "\u{0301}"],
    ["異体字セレクタ補助", "\u{E0100}"],
    ["左から右の印", "\u{200E}"],
    ["左から右の分離", "\u{2066}"],
    ["ソフトハイフン", "\u{00AD}"],
    ["モンゴル語の母音分離", "\u{180E}"],
    ["タグ文字", "\u{E0041}"],
  ])("%s だけなら送れない", (_, text) => {
    expect(sendableText(text)).toBeUndefined()
  })

  it.each([
    ["é", "cafe\u{0301}"],
    ["赤いハート", "愛\u{2764}\u{FE0F}"],
    ["ZWJ の絵文字", "あ\u{1F469}\u{200D}\u{1F4BB}"],
  ])("末尾の %s は削られない", (_, text) => {
    expect(sendableText(`${text} \u{200B}\n`)).toBe(text)
  })

  it("ゼロ幅接合子でつないだ絵文字は送る文に残る", () => {
    expect(sendableText("\u{1F469}\u{200D}\u{1F4BB}")).toBe("\u{1F469}\u{200D}\u{1F4BB}")
  })
})
