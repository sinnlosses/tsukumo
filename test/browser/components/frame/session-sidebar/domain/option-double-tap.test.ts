import { describe, expect, it } from "vitest"

import {
  type OptionTapEvent,
  type OptionTapState,
  readOptionDoubleTap,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/option-double-tap.ts"

const OPTION_DOUBLE_TAP_MS = 400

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

describe("readOptionDoubleTap", () => {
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
    for (const modifiers of [{ repeat: true }, { ctrlKey: true }, { isComposing: true }]) {
      expect(
        taps([
          [option(), 1000],
          [option("AltLeft", modifiers), 1050],
        ]),
      ).toEqual([false, false])
    }
  })
})
