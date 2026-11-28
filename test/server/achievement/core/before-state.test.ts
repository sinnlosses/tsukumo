import { describe, expect, it } from "vitest"

import { beforeState } from "../../../../src/server/achievement/core/before-state.ts"

// 本文はすべて手で書いた架空のもの。取れないときは空文字列。

describe("beforeState", () => {
  it("最初の地の文を、最初の「。」までの1文で取る", () => {
    expect(beforeState("架空の状況がある。続きの文。")).toBe("架空の状況がある。")
  })

  it("見出しだけの本文は取れない", () => {
    expect(beforeState("## 架空の見出し\n\n### 別の見出し")).toBe("")
  })

  it("見出し・空行・表・コードの囲いを飛ばして、最初の地の文を取る", () => {
    const body = [
      "## 架空の見出し",
      "",
      "| 列 | 値 |",
      "| --- | --- |",
      "```",
      "架空のコード。",
      "```",
      "表のあとの地の文。次の文。",
    ].join("\n")
    expect(beforeState(body)).toBe("表のあとの地の文。")
  })

  it("頭の箇条の記号を外す", () => {
    expect(beforeState("- 架空の箇条。")).toBe("架空の箇条。")
    expect(beforeState("* 星の箇条。")).toBe("星の箇条。")
    expect(beforeState("+ 加算の箇条。")).toBe("加算の箇条。")
    expect(beforeState("> 引用の行。")).toBe("引用の行。")
    expect(beforeState("1. 番号の箇条。")).toBe("番号の箇条。")
  })

  it("「。」が無い行は行全体を取る", () => {
    expect(beforeState("句点の無い行")).toBe("句点の無い行")
  })

  it("空の本文・空白だけの本文は取れない", () => {
    expect(beforeState("")).toBe("")
    expect(beforeState("  \n\n")).toBe("")
  })

  it("閉じない囲いの中は地の文にしない", () => {
    expect(beforeState("```\n架空のコード")).toBe("")
  })

  it("120字を超える1文は120字で切って「…」を付ける", () => {
    const long = "あ".repeat(130)
    expect(beforeState(`${long}。`)).toBe(`${"あ".repeat(120)}…`)
    expect(beforeState("い".repeat(120))).toBe("い".repeat(120))
  })

  it("コードポイントで数える（サロゲートペアを割らない）", () => {
    const long = "𠮷".repeat(121)
    expect(beforeState(long)).toBe(`${"𠮷".repeat(120)}…`)
  })
})
