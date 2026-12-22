import { describe, expect, it } from "vitest"

import { hubListWidthRange } from "../../../../../../src/browser/components/page/hub/domain/hub-list-width.ts"

describe("hubListWidthRange", () => {
  it("覚えた幅が無ければ設定の幅を使い、ビューポートの幅では変わらない", () => {
    expect(hubListWidthRange(1200, 320).now).toBe(320)
    expect(hubListWidthRange(2000, 320).now).toBe(320)
    expect(hubListWidthRange(1500, 400).now).toBe(400)
  })

  it("下限は 240px、上限は部屋に 761px と余白・枠を残す幅", () => {
    expect(hubListWidthRange(1500, 320)).toEqual({ now: 320, min: 240, max: 1500 - 22 - 761 })
  })

  it("覚えた幅は設定の幅より先に使い、可動域に収める", () => {
    expect(hubListWidthRange(1500, 320, 300).now).toBe(300)
    expect(hubListWidthRange(1500, 320, 100).now).toBe(240)
    expect(hubListWidthRange(1500, 320, 1400).now).toBe(717)
  })

  it("部屋に 761px を残せない窓では設定の幅も下限まで詰まる", () => {
    expect(hubListWidthRange(900, 360)).toEqual({ now: 240, min: 240, max: 240 })
    expect(hubListWidthRange(900, 360, 360)).toEqual({ now: 240, min: 240, max: 240 })
  })
})
