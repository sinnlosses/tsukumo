import { describe, expect, it } from "vitest"

import { nextFloor, parseFloor, renderFloor } from "../../../scripts/shared/count-ledger.ts"

describe("nextFloor", () => {
  it("実数が減ったら基底値を下げる", () => {
    expect(nextFloor(730, 700, 0)).toBe(700)
  })

  it("実数が増えても基底値を上げない", () => {
    expect(nextFloor(730, 800, 0)).toBe(730)
  })

  it("理由行の分だけ実数から引く", () => {
    expect(nextFloor(730, 700, 5)).toBe(695)
  })
})

describe("parseFloor", () => {
  it("改行つきの整数を読む", () => {
    expect(parseFloor("730\n")).toBe(730)
  })

  it.each(["", "abc", "7.5\n"])("整数でないと throw する: %j", (text) => {
    expect(() => parseFloor(text)).toThrow("整数でない")
  })
})

describe("renderFloor", () => {
  it("整数と改行だけを書く", () => {
    expect(renderFloor(730)).toBe("730\n")
  })
})
