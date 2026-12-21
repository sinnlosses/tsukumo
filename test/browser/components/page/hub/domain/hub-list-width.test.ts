import { describe, expect, it } from "vitest"

import { hubListWidthRange } from "../../../../../../src/browser/components/page/hub/domain/hub-list-width.ts"

describe("hubListWidthRange", () => {
  it("覚えた幅が無ければビューポートの 24% を 280〜400px に収める", () => {
    expect(hubListWidthRange(1100).now).toBe(280)
    expect(hubListWidthRange(1500).now).toBe(360)
    expect(hubListWidthRange(2000).now).toBe(400)
  })

  it("下限は 240px、上限は部屋に 761px と余白・枠を残す幅", () => {
    expect(hubListWidthRange(1500)).toEqual({ now: 360, min: 240, max: 1500 - 22 - 761 })
  })

  it("覚えた幅は可動域に収める", () => {
    expect(hubListWidthRange(1500, 300).now).toBe(300)
    expect(hubListWidthRange(1500, 100).now).toBe(240)
    expect(hubListWidthRange(1500, 1400).now).toBe(717)
  })

  it("部屋に 761px を残せない窓では上限が下限と同じになる", () => {
    expect(hubListWidthRange(900, 360)).toEqual({ now: 240, min: 240, max: 240 })
  })
})
