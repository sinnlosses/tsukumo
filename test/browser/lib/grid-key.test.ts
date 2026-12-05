import { describe, expect, it } from "vitest"

import { type GridKeyEvent, gridKeyDigit } from "../../../src/browser/lib/grid-key.ts"

function press(code: string, modifiers: Partial<GridKeyEvent> = {}): GridKeyEvent {
  return {
    code,
    metaKey: false,
    ctrlKey: true,
    altKey: true,
    shiftKey: false,
    isComposing: false,
    ...modifiers,
  }
}

describe("gridKeyDigit", () => {
  it("⌃⌥ と数字は、上段でもテンキーでもその数字を返す", () => {
    expect(gridKeyDigit(press("Digit1"))).toBe(1)
    expect(gridKeyDigit(press("Digit0"))).toBe(0)
    expect(gridKeyDigit(press("Numpad9"))).toBe(9)
  })

  it("⌃ だけ・⌥ だけ・⌘ や ⇧ を足した押し方・変換中は読まない", () => {
    expect(gridKeyDigit(press("Digit1", { altKey: false }))).toBe("none")
    expect(gridKeyDigit(press("Digit1", { ctrlKey: false }))).toBe("none")
    expect(gridKeyDigit(press("Digit1", { metaKey: true }))).toBe("none")
    expect(gridKeyDigit(press("Digit1", { shiftKey: true }))).toBe("none")
    expect(gridKeyDigit(press("Digit1", { isComposing: true }))).toBe("none")
  })

  it("数字でないキーは読まない", () => {
    expect(gridKeyDigit(press("KeyA"))).toBe("none")
    expect(gridKeyDigit(press("Escape"))).toBe("none")
  })
})
