import { describe, expect, it } from "vitest"

import {
  foldedTurnIdsOf,
  useFoldedTurns,
} from "../../../../../../src/browser/components/page/conversation/stores/folded-turn.ts"

const TURNS = [0, 1, 2, 3, 4]

function folded(generation: number): readonly number[] {
  return [...foldedTurnIdsOf(useFoldedTurns.getState(), generation, TURNS)]
}

describe("useFoldedTurns", () => {
  it("畳み終えた番号を足していく", () => {
    const { fold } = useFoldedTurns.getState()
    fold(1, [0])
    fold(1, [3])

    expect(folded(1)).toEqual([0, 3])
  })

  it("世代が違えば、最新の3件より古い番号の全部", () => {
    useFoldedTurns.getState().fold(1, [4])

    expect(folded(2)).toEqual([0, 1])
  })

  it("世代が替わって書くと、前の世代の番号は残らない", () => {
    const { fold } = useFoldedTurns.getState()
    fold(1, [4])
    fold(2, [0])

    expect(folded(2)).toEqual([0])
  })
})
