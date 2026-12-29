import { describe, expect, it } from "vitest"

import { stacksComparedImages } from "../../../../../src/browser/features/report/domain/compare-stack.ts"

const LANDSCAPE = { width: 800, height: 500 }
const PORTRAIT = { width: 390, height: 844 }

describe("stacksComparedImages", () => {
  it("横に並べると原寸の半分より小さくなる横長の対は積む", () => {
    expect(stacksComparedImages({ before: LANDSCAPE, after: LANDSCAPE }, 720)).toBe(true)
  })

  it("横に並べても原寸の半分以上になる器では並べる", () => {
    expect(stacksComparedImages({ before: LANDSCAPE, after: LANDSCAPE }, 960)).toBe(false)
  })

  it("縦長の画像の対は並べる", () => {
    expect(stacksComparedImages({ before: PORTRAIT, after: PORTRAIT }, 360)).toBe(false)
  })

  it("幅か寸法が分からないあいだは並べる", () => {
    expect(stacksComparedImages({ before: LANDSCAPE }, 0)).toBe(false)
    expect(stacksComparedImages({}, 720)).toBe(false)
  })
})
