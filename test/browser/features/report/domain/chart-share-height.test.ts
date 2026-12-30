import { describe, expect, it } from "vitest"

import { shareHeightOf } from "../../../../../src/browser/features/report/domain/chart-share-height.ts"

describe("shareHeightOf", () => {
  it.each([
    [1, 86],
    [2, 149],
    [3, 210],
  ])("系列が %i つの高さは %i px", (seriesCount, height) => {
    expect(shareHeightOf(seriesCount)).toBe(height)
  })
})
