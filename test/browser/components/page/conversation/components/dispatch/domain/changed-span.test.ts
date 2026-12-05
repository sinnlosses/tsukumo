import { describe, expect, it } from "vitest"

import { changedSpan } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/changed-span.ts"

describe("changedSpan", () => {
  it("補完の確定は、打った途中の語だけを置き換える区間になる", () => {
    expect(changedSpan("前置き /cl", "前置き /clear ")).toEqual({
      from: 7,
      to: 7,
      insert: "ear ",
    })
    expect(changedSpan("/ 後ろ", "/clear 後ろ")).toEqual({ from: 1, to: 1, insert: "clear" })
  })

  it("中ほどの書き換えは、共通の頭と尻を除いた区間になる", () => {
    expect(changedSpan("abcXYZdef", "abc12def")).toEqual({ from: 3, to: 6, insert: "12" })
  })

  it("繰り返す字の足し引きでも、頭と尻を重ねて数えない", () => {
    expect(changedSpan("aa", "aaa")).toEqual({ from: 2, to: 2, insert: "a" })
    expect(changedSpan("aaa", "aa")).toEqual({ from: 2, to: 3, insert: "" })
  })

  it("同じ文面は空の区間になる", () => {
    expect(changedSpan("架空", "架空")).toEqual({ from: 2, to: 2, insert: "" })
  })

  it("サロゲートペアの上位が同じでも、ペアの途中で区間を始めない", () => {
    expect(changedSpan("a😀b", "a😃b")).toEqual({ from: 1, to: 3, insert: "😃" })
  })

  it("サロゲートペアの下位が同じでも、ペアの途中で区間を終えない", () => {
    expect(changedSpan("a\u{10000}", "a\u{10400}")).toEqual({
      from: 1,
      to: 3,
      insert: "\u{10400}",
    })
  })
})
