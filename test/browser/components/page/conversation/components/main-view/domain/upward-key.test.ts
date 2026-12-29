import { describe, expect, it } from "vitest"

import { isUpwardKey } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/upward-key.ts"

describe("isUpwardKey", () => {
  const plain = { isComposing: false, shiftKey: false }

  it.each([
    ["ArrowUp", false, true],
    ["PageUp", false, true],
    ["Home", false, true],
    [" ", true, true],
    [" ", false, false],
    ["ArrowDown", false, false],
    ["PageDown", false, false],
  ])("%s（Shift %s）→ %s", (key, shiftKey, expected) => {
    expect(isUpwardKey({ ...plain, key, shiftKey })).toBe(expected)
  })

  it("入力要素の中と変換中は数えない", () => {
    const target = document.createElement("textarea")
    expect(isUpwardKey({ ...plain, key: "ArrowUp", target })).toBe(false)
    expect(isUpwardKey({ ...plain, key: "ArrowUp", isComposing: true })).toBe(false)
  })
})
