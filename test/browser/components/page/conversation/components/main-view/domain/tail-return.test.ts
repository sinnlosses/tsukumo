import { describe, expect, it } from "vitest"

import type { ReaderPlace } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reader-place.ts"
import { tailReturnOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/tail-return.ts"

const ABOVE = { kind: "above", countWhenLeft: 10, newest: "above" } as const satisfies ReaderPlace
const REACHED = {
  kind: "above",
  countWhenLeft: 10,
  newest: "reached",
} as const satisfies ReaderPlace

describe("下端の矢印の口の値", () => {
  it("作業中は、離れてからの件数の増えを、まだ見ていない新しい行として数える", () => {
    expect(tailReturnOf(ABOVE, 10, true)).toEqual({ kind: "away", unseen: 0 })
    expect(tailReturnOf(REACHED, 13, true)).toEqual({ kind: "away", unseen: 3 })
  })

  it("完了のあとは、最新の依頼より上を読んでいるあいだだけ、最新へ移る口を出す", () => {
    expect(tailReturnOf(ABOVE, 13, false)).toEqual({ kind: "newest" })
    expect(tailReturnOf(REACHED, 13, false)).toEqual({ kind: "none" })
  })

  it("末尾にいるあいだは出さない", () => {
    expect(tailReturnOf({ kind: "tail" }, 13, true)).toEqual({ kind: "none" })
    expect(tailReturnOf({ kind: "tail" }, 13, false)).toEqual({ kind: "none" })
  })
})
