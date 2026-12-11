import { describe, expect, it } from "vitest"

import {
  heldBandHeightAfter,
  NOT_HELD,
} from "../../../../../../../../src/browser/components/page/conversation/components/voice-band/domain/held-band-height.ts"

describe("heldBandHeightAfter", () => {
  it("同じやり取りの作業中は、短いセリフに替わっても最も高かった高さを保つ", () => {
    const tall = heldBandHeightAfter({ turnId: 1, px: 44 }, 92, 1)
    expect(heldBandHeightAfter(tall, 44, 1)).toEqual({ turnId: 1, px: 92 })
  })

  it("次のやり取りの作業中に替わったら、いまの高さから測り直す", () => {
    expect(heldBandHeightAfter({ turnId: 1, px: 92 }, 44, 2)).toEqual({ turnId: 2, px: 44 })
  })

  it("作業中でなければ保たない", () => {
    expect(heldBandHeightAfter({ turnId: 1, px: 92 }, 44)).toEqual(NOT_HELD)
  })
})
