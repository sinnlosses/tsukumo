import { describe, expect, it } from "vitest"

import { neighborKeyOf, tabStopKeyOf } from "../../../src/browser/domain/tab-stop-group.ts"

const KEYS = ["a", "b", "c"] as const

describe("tabStopKeyOf", () => {
  it.each([
    { name: "群の中のフォーカスが先", chosen: "b", focused: "c", expected: "c" },
    { name: "フォーカスが無ければ開いている口", chosen: "b", expected: "b" },
    { name: "どちらも無ければ先頭", expected: "a" },
    { name: "keys に無いフォーカスは飛ばす", chosen: "b", focused: "x", expected: "b" },
    { name: "keys に無い開いている口も飛ばす", chosen: "x", expected: "a" },
  ])("$name", ({ chosen, focused, expected }) => {
    expect(
      tabStopKeyOf({
        keys: KEYS,
        ...(chosen === undefined ? {} : { chosen }),
        ...(focused === undefined ? {} : { focused }),
      }),
    ).toBe(expected)
  })

  it("keys が空なら無い", () => {
    expect(tabStopKeyOf({ keys: [], chosen: "a", focused: "a" })).toBeUndefined()
  })
})

describe("neighborKeyOf", () => {
  it("隣へ移り、端では止まって回り込まない", () => {
    expect(neighborKeyOf(KEYS, "a", 1)).toBe("b")
    expect(neighborKeyOf(KEYS, "c", -1)).toBe("b")
    expect(neighborKeyOf(KEYS, "c", 1)).toBeUndefined()
    expect(neighborKeyOf(KEYS, "a", -1)).toBeUndefined()
  })

  it("keys に無い鍵からは動かない", () => {
    expect(neighborKeyOf(KEYS, "x", 1)).toBeUndefined()
  })
})
