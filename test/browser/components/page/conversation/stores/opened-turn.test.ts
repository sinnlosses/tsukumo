import { describe, expect, it } from "vitest"

import {
  openedTurnIdsOf,
  useOpenedTurns,
} from "../../../../../../src/browser/components/page/conversation/stores/opened-turn.ts"

function opened(generation: number): readonly number[] {
  return [...openedTurnIdsOf(useOpenedTurns.getState(), generation)]
}

describe("useOpenedTurns", () => {
  it("押すたびに開閉し、ほかの開いた番号は残る", () => {
    const { toggle } = useOpenedTurns.getState()
    toggle(1, 3)
    toggle(1, 5)
    expect(opened(1)).toEqual([3, 5])

    toggle(1, 3)
    expect(opened(1)).toEqual([5])
  })

  it("open は、開いているものを閉じない", () => {
    const { open } = useOpenedTurns.getState()
    open(1, 3)
    open(1, 3)

    expect(opened(1)).toEqual([3])
  })

  it("世代が替わると空になり、前の世代の番号は戻らない", () => {
    const { open } = useOpenedTurns.getState()
    open(1, 3)
    expect(opened(2)).toEqual([])

    open(2, 4)
    expect(opened(2)).toEqual([4])
    expect(opened(1)).toEqual([])
  })
})
