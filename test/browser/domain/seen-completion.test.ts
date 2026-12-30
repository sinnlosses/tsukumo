import { describe, expect, it } from "vitest"

import {
  isCompletionSeen,
  type SeenCompletions,
  seenCompletionsAfter,
} from "../../../src/browser/domain/seen-completion.ts"
import { fakeSessionOverview, shownProgress } from "../../fixture/session-overview.ts"

function completionAt(settledAt: number, slot = 1) {
  return fakeSessionOverview(slot, {
    status: "done",
    progress: shownProgress({ origin: { kind: "settled", startedAt: 0, settledAt } }),
  })
}

describe("seenCompletionsAfter", () => {
  it("描いている件が終わった完了なら、番号ごとに最新の時刻だけを持つ", () => {
    const first = seenCompletionsAfter({}, completionAt(100))
    const both = seenCompletionsAfter(first, completionAt(200, 2))

    expect(both).toEqual({ 1: 100, 2: 200 })
    expect(seenCompletionsAfter(both, completionAt(300))).toEqual({ 1: 300, 2: 200 })
  })

  it.each([
    ["描いている件が無い", undefined],
    ["記録済みの完了", completionAt(100)],
    ["作業中", { ...completionAt(200), status: "working" as const }],
    ["失敗", { ...completionAt(200), status: "failed" as const }],
    ["進みの無い完了", fakeSessionOverview(1, { status: "done" })],
    ["数え終えていない完了", fakeSessionOverview(1, { status: "done", progress: shownProgress() })],
  ])("%s なら同じ参照を返す", (_name, shown) => {
    const seen = { 1: 100 } satisfies SeenCompletions

    expect(seenCompletionsAfter(seen, shown)).toBe(seen)
  })
})

describe("isCompletionSeen", () => {
  it("番号と終わった時刻の両方が一致したときだけ、見終わったとみなす", () => {
    const seen = { 1: 100 } satisfies SeenCompletions

    expect(isCompletionSeen(seen, completionAt(100))).toBe(true)
    expect(isCompletionSeen(seen, completionAt(200))).toBe(false)
    expect(isCompletionSeen(seen, completionAt(100, 2))).toBe(false)
    expect(
      isCompletionSeen(seen, fakeSessionOverview(1, { status: "done", progress: shownProgress() })),
    ).toBe(false)
  })
})
