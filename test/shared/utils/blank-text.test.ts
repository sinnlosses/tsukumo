import { describe, expect, it } from "vitest"

import { isBlankText } from "../../../src/shared/utils/blank-text.ts"

describe("isBlankText", () => {
  it.each([
    ["空文字", ""],
    ["空白と改行", " \n\t"],
    ["ゼロ幅スペース・BOM・全角空白", "\u{200B}\u{FEFF}\u{3000}"],
    ["右から左への上書き", "\u{202E}"],
    ["片割れの上位サロゲート", "\u{D800}"],
    ["結合文字だけ", "\u{0301}"],
    ["異体字セレクタ補助", "\u{E0100}"],
    ["左から右の印", "\u{200E}"],
    ["左から右の分離", "\u{2066}"],
    ["ソフトハイフン", "\u{00AD}"],
    ["モンゴル語の母音分離", "\u{180E}"],
    ["タグ文字", "\u{E0041}"],
    ["ハングルの詰め物", "\u{3164}"],
  ])("%s だけなら空", (_, text) => {
    expect(isBlankText(text)).toBe(true)
  })

  it.each([
    ["é（e＋結合文字）", "e\u{0301}"],
    ["赤いハート", "\u{2764}\u{FE0F}"],
    ["ZWJ の絵文字", "\u{1F469}\u{200D}\u{1F4BB}"],
    ["国旗", "\u{1F1EF}\u{1F1F5}"],
    ["日本語", "あ"],
  ])("%s は空でない", (_, text) => {
    expect(isBlankText(text)).toBe(false)
  })
})
