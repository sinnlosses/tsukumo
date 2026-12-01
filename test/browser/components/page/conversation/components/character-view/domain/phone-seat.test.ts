import { describe, expect, it } from "vitest"

import { topLeftSeatYields } from "../../../../../../../../src/browser/components/page/conversation/components/character-view/domain/phone-seat.ts"

describe("topLeftSeatYields", () => {
  it.each([
    { name: "顔の位置が無いパックは3席とも出す", faceAt: undefined, expected: false },
    { name: "顔が左上の席の箱に入るなら退く", faceAt: { x: 0.2, y: 0.2 }, expected: true },
    { name: "顔が右寄りなら出す", faceAt: { x: 0.5, y: 0.25 }, expected: false },
    { name: "顔が下寄りなら出す", faceAt: { x: 0.2, y: 0.6 }, expected: false },
    { name: "箱の縁の点は入るとみなす", faceAt: { x: 42 / 124, y: 54 / 150 }, expected: true },
  ])("$name", ({ faceAt, expected }) => {
    expect(topLeftSeatYields(faceAt)).toBe(expected)
  })
})
