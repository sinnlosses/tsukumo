import { describe, expect, it } from "vitest"

import { bakeGeometry, blurAndSaturate } from "../../../src/browser/domain/panel-backdrop.ts"

function flatPixels(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
): {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
} {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < data.length; index += 4) {
    data.set(rgba, index)
  }
  return { width, height, data }
}

describe("blurAndSaturate", () => {
  it.each([1.5, 2, 3.7, 8])("1点の広がりの標準偏差は指定 %f の ±10% に入る", (sigma) => {
    const size = 101
    const pixels = flatPixels(size, size, [0, 0, 0, 255])
    const center = (50 * size + 50) * 4
    pixels.data.set([255, 255, 255, 255], center)

    const blurred = blurAndSaturate(pixels, sigma)

    let total = 0
    let moment = 0
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const value = blurred.data[(y * size + x) * 4] ?? 0
        total += value
        moment += value * (x - 50) ** 2
      }
    }
    const spread = Math.sqrt(moment / total)
    expect(spread).toBeGreaterThan(sigma * 0.9)
    expect(spread).toBeLessThan(sigma * 1.1)
  })

  it("平らな入力は平らなまま返る", () => {
    const blurred = blurAndSaturate(flatPixels(23, 17, [111, 227, 205, 255]), 4)
    const first = blurred.data.slice(0, 4)
    for (let index = 0; index < blurred.data.length; index += 4) {
      expect(blurred.data.slice(index, index + 4)).toEqual(first)
    }
  })

  it("saturate(1.15) を当て、地 #191720 は 25.1・22.8・33.2 になる", () => {
    const blurred = blurAndSaturate(flatPixels(3, 3, [0x19, 0x17, 0x20, 255]), 2)
    const [red = 0, green = 0, blue = 0, alpha = 0] = blurred.data
    expect([red, green, blue].map((value) => Math.round(value * 10) / 10)).toEqual([
      25.1, 22.8, 33.2,
    ])
    expect(alpha).toBe(255)
  })
})

describe("bakeGeometry", () => {
  it.each([
    [
      "横に余る素材は左右を切る",
      { width: 2000, height: 1000 },
      { x: 500, y: 0, width: 1000, height: 1000 },
    ],
    [
      "縦に余る素材は上を切って下端に合わせる",
      { width: 1000, height: 3000 },
      { x: 0, y: 2000, width: 1000, height: 1000 },
    ],
  ])("%s（cover・center bottom）", (_name, source, crop) => {
    expect(bakeGeometry(source, { width: 1000, height: 1000 }, 12).crop).toEqual(crop)
  })

  it("ぼかし 1px でも窓と同じ画素数の絵を作らない", () => {
    expect(
      bakeGeometry({ width: 2000, height: 1000 }, { width: 1000, height: 800 }, 1).output,
    ).toEqual({
      width: 500,
      height: 400,
    })
  })
})
