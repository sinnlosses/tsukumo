import { describe, expect, it } from "vitest"

import { readingTurnIdOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reading-turn.ts"

/** 0 は上へ流れ、1 は線の上、2 は線より下。 */
const TURNS = [
  { turnId: 0, headGapPx: -600 },
  { turnId: 1, headGapPx: 12 },
  { turnId: 2, headGapPx: 13 },
]

const RESTING = { turns: TURNS, stage: "resting", reader: "above" } as const

describe("読んでいるやり取り", () => {
  it("依頼の上端が線の 12px 下までに来た最後の1件", () => {
    expect(readingTurnIdOf(RESTING)).toBe(1)
  })

  it("1件も線に届いていなければ先頭", () => {
    expect(readingTurnIdOf({ ...RESTING, turns: [{ turnId: 5, headGapPx: 40 }] })).toBe(5)
  })

  it("作業中と答え待ちは、下端を見ていれば最新", () => {
    for (const stage of ["following", "asking"] as const) {
      expect(readingTurnIdOf({ ...RESTING, stage, reader: "tail" })).toBe(2)
      expect(readingTurnIdOf({ ...RESTING, stage })).toBe(1)
    }
  })

  it("閉じたあとは、下端を見ていても位置で決める", () => {
    expect(readingTurnIdOf({ ...RESTING, reader: "tail" })).toBe(1)
  })

  it("選んだ1件は、並びに残っていれば位置より先", () => {
    expect(
      readingTurnIdOf({ ...RESTING, stage: "following", reader: "tail", chosenTurnId: 0 }),
    ).toBe(0)
    expect(readingTurnIdOf({ ...RESTING, chosenTurnId: 9 })).toBe(1)
  })

  it("やり取りが無ければ無い", () => {
    expect(readingTurnIdOf({ ...RESTING, turns: [] })).toBeUndefined()
  })
})
