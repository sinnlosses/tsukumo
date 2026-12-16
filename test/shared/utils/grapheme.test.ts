import { describe, expect, it } from "vitest"

import { countGraphemes, splitGraphemes } from "../../../src/shared/utils/grapheme.ts"

const FAMILY = ["👨", "👩", "👧", "👦"].join(String.fromCodePoint(0x200d))

describe("splitGraphemes", () => {
  it("ZWJ 列・国旗・結合文字を1字にまとめる", () => {
    expect(splitGraphemes(`a${FAMILY}🇯🇵é`)).toEqual(["a", FAMILY, "🇯🇵", "é"])
  })
})

describe("countGraphemes", () => {
  it("見た目の字数を数える", () => {
    expect(countGraphemes(FAMILY.repeat(4))).toBe(4)
    expect(countGraphemes("")).toBe(0)
  })
})
