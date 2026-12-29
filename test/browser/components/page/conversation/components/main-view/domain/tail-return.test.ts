import { describe, expect, it } from "vitest"

import { tailReturnOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/tail-return.ts"

describe("「末尾へ」の口の値", () => {
  it("離れてからの件数の増えを、まだ見ていない新しい行として数える", () => {
    const above = { kind: "above", countWhenLeft: 10 } as const

    expect(tailReturnOf(above, 10, true)).toEqual({ kind: "away", unseen: 0 })
    expect(tailReturnOf(above, 13, true)).toEqual({ kind: "away", unseen: 3 })
  })

  it("末尾にいるあいだと、末尾を追っていないあいだは出さない", () => {
    expect(tailReturnOf({ kind: "tail" }, 13, true)).toEqual({ kind: "none" })
    expect(tailReturnOf({ kind: "above", countWhenLeft: 10 }, 13, false)).toEqual({ kind: "none" })
  })
})
