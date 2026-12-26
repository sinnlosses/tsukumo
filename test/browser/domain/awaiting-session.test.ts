import { describe, expect, it } from "vitest"

import { nextAwaitingSlot } from "../../../src/browser/domain/awaiting-session.ts"
import { fakeSessionOverview } from "../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"

/** 並びの順の番号のうち、`awaiting` に書いた件だけが答え待ちの概況。 */
function overviewsOf(slots: readonly number[], awaiting: readonly number[]) {
  return slots.map((slot) =>
    fakeSessionOverview(slot, {
      status: awaiting.includes(slot) ? "awaiting-answer" : "working",
    }),
  )
}

describe("nextAwaitingSlot", () => {
  it.each([
    { name: "並びの順で次", slots: [3, 1, 2, 4], awaiting: [3, 4], shown: 1, next: 4 },
    { name: "最後の次は最初へ戻る", slots: [3, 1, 2], awaiting: [3], shown: 2, next: 3 },
    { name: "描いている件の次を先に見る", slots: [1, 2, 3], awaiting: [1, 2], shown: 1, next: 2 },
    { name: "描いている件だけならその件", slots: [1, 2], awaiting: [1], shown: 1, next: 1 },
    { name: "並びに無い件からは最初", slots: [2, 3], awaiting: [2, 3], shown: 9, next: 2 },
    { name: "答え待ちが無い", slots: [1, 2], awaiting: [], shown: 1, next: "none" },
    { name: "1件も無い", slots: [], awaiting: [], shown: 1, next: "none" },
  ])("$name", ({ slots, awaiting, shown, next }) => {
    expect(nextAwaitingSlot(overviewsOf(slots, awaiting), checkedSessionSlot(shown))).toBe(next)
  })

  it("描いている件が無ければ最初の答え待ち", () => {
    expect(nextAwaitingSlot(overviewsOf([1, 2, 3], [2, 3]))).toBe(2)
  })
})
