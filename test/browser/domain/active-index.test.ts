import { describe, expect, it } from "vitest"

import { moveActiveIndex } from "../../../src/browser/domain/active-index.ts"

describe("moveActiveIndex", () => {
  it("端で止まる", () => {
    expect(moveActiveIndex(0, -1, 3)).toBe(0)
    expect(moveActiveIndex(2, 1, 3)).toBe(2)
    expect(moveActiveIndex(1, 1, 3)).toBe(2)
  })

  it("当たりが0件なら -1、範囲外からの ↓ は 0", () => {
    expect(moveActiveIndex(0, 1, 0)).toBe(-1)
    expect(moveActiveIndex(-1, 1, 3)).toBe(0)
  })
})
