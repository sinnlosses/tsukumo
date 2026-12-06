import { describe, expect, it } from "vitest"

import { isUserPlainWordSpelling } from "../../../src/shared/report/user-plain-word-spelling.ts"

describe("isUserPlainWordSpelling", () => {
  it("ちょうど20字の語は通す", () => {
    expect(isUserPlainWordSpelling("架".repeat(20))).toBe(true)
  })

  it.each([
    ["21字", "架".repeat(21)],
    ["0字", ""],
    ["空白入り", "架空 語"],
    ["全角の空白入り", "架空　語"],
    ["改行入り", "架空\n語"],
    ["前後の空白", " 架空語 "],
  ])("%sの語は通さない", (_name, text) => {
    expect(isUserPlainWordSpelling(text)).toBe(false)
  })

  it("絵文字は1字に数える", () => {
    const word = `${"架".repeat(19)}🍣`

    expect(isUserPlainWordSpelling(word)).toBe(true)
    expect(isUserPlainWordSpelling(`${word}架`)).toBe(false)
  })
})
