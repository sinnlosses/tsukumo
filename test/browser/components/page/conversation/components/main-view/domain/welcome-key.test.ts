import { describe, expect, it } from "vitest"

import {
  welcomeKeyOf,
  type WelcomeKeyEvent,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/welcome-key.ts"

function press(key: string, rest: Partial<WelcomeKeyEvent> = {}): WelcomeKeyEvent {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    isComposing: false,
    target: undefined,
    ...rest,
  }
}

describe("始め方の一覧と次の一手のキー", () => {
  it("1〜9 はカードの位置、← は前のやり取り", () => {
    expect(welcomeKeyOf(press("1"))).toEqual({ kind: "card", index: 0 })
    expect(welcomeKeyOf(press("3"))).toEqual({ kind: "card", index: 2 })
    expect(welcomeKeyOf(press("9"))).toEqual({ kind: "card", index: 8 })
    expect(welcomeKeyOf(press("ArrowLeft"))).toEqual({ kind: "previous" })
  })

  it("ほかのキーは読まない（/ は画面全体のショートカットが持つ）", () => {
    expect(welcomeKeyOf(press("/"))).toBeUndefined()
    expect(welcomeKeyOf(press("0"))).toBeUndefined()
    expect(welcomeKeyOf(press("10"))).toBeUndefined()
    expect(welcomeKeyOf(press("a"))).toBeUndefined()
  })

  it("書ける要素の上では読まない", () => {
    const textArea = document.createElement("textarea")

    expect(welcomeKeyOf(press("1", { target: textArea }))).toBeUndefined()
  })

  it("修飾キー付き・変換中は読まない", () => {
    expect(welcomeKeyOf(press("1", { metaKey: true }))).toBeUndefined()
    expect(welcomeKeyOf(press("ArrowLeft", { altKey: true }))).toBeUndefined()
    expect(welcomeKeyOf(press("1", { isComposing: true }))).toBeUndefined()
  })
})
