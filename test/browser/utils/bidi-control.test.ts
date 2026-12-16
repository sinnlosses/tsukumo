import { describe, expect, it } from "vitest"

import { countBidiControls, markBidiControls } from "../../../src/browser/utils/bidi-control.ts"

// 整形が制御文字の実体へ戻さないよう、コードポイントの番号から作る。
const char = (codePoint: number): string => String.fromCodePoint(codePoint)
const CODE_POINTS = [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]
const name = (codePoint: number): string => `U+${codePoint.toString(16).toUpperCase()}`

describe("markBidiControls", () => {
  it.each(CODE_POINTS)("%i を番号つきの印にする", (codePoint) => {
    expect(markBidiControls(`a${char(codePoint)}b`)).toBe(`a⟦${name(codePoint)}⟧b`)
  })

  it("ほかの字（暗黙の印を含む）と順は変えない", () => {
    const text = `x${char(0x200e)}y${char(0x202e)} z${char(0x2066)}w${char(0x2069)} 日本語`
    expect(markBidiControls(text)).toBe(`x${char(0x200e)}y⟦U+202E⟧ z⟦U+2066⟧w⟦U+2069⟧ 日本語`)
  })
})

describe("countBidiControls", () => {
  it("9つの字だけを数える", () => {
    expect(
      countBidiControls(`${CODE_POINTS.map(char).join("")}${char(0x200e)}${char(0x200f)}`),
    ).toBe(9)
    expect(countBidiControls("plain")).toBe(0)
  })
})
