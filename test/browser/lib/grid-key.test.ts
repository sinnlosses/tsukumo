import { describe, expect, it } from "vitest"

import {
  type GridKeyEvent,
  gridKeyDigit,
  OPTION_DOUBLE_TAP_MS,
  type OptionTapEvent,
  type OptionTapState,
  readOptionDoubleTap,
} from "../../../src/browser/lib/grid-key.ts"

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

describe("readOptionDoubleTap", () => {
  function option(code = "AltLeft", modifiers: Partial<OptionTapEvent> = {}): OptionTapEvent {
    return {
      code,
      metaKey: false,
      ctrlKey: false,
      altKey: true,
      shiftKey: false,
      isComposing: false,
      repeat: false,
      ...modifiers,
    }
  }

  function taps(steps: readonly (readonly [OptionTapEvent, number])[]): boolean[] {
    let state: OptionTapState = {}
    return steps.map(([event, at]) => {
      const result = readOptionDoubleTap(state, event, at)
      state = result.state
      return result.doubleTap
    })
  }

  it("⌥ を間を置かず2回押すと2回目で成立し、3回目は数え直す", () => {
    expect(
      taps([
        [option(), 1000],
        [option("AltRight"), 1000 + OPTION_DOUBLE_TAP_MS],
        [option(), 1100 + OPTION_DOUBLE_TAP_MS],
      ]),
    ).toEqual([false, true, false])
  })

  it("間が空きすぎると成立しない", () => {
    expect(
      taps([
        [option(), 1000],
        [option(), 1001 + OPTION_DOUBLE_TAP_MS],
      ]),
    ).toEqual([false, false])
  })

  it("あいだに別のキーを打つと数え直す（⌥ で記号を打つときに成立しない）", () => {
    expect(
      taps([
        [option(), 1000],
        [option("KeyA"), 1050],
        [option(), 1100],
      ]),
    ).toEqual([false, false, false])
  })

  it("押しっぱなしの繰り返し・ほかの修飾キーとの組み合わせ・変換中は数えない", () => {
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { repeat: true }), 1050],
      ]),
    ).toEqual([false, false])
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { ctrlKey: true }), 1050],
      ]),
    ).toEqual([false, false])
    expect(
      taps([
        [option(), 1000],
        [option("AltLeft", { isComposing: true }), 1050],
      ]),
    ).toEqual([false, false])
  })
})
