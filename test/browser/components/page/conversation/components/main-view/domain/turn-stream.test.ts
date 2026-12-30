import { describe, expect, it } from "vitest"

import { turnStreamOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-stream.ts"
import type { MainViewTurn } from "../../../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { turn } from "../../../../../../../fixture/turn.ts"

function turnsOf(count: number): readonly MainViewTurn[] {
  return Array.from({ length: count }, (_unused, id) => ({ ...turn([]), id }))
}

/** `foldedIds` を省くと、全部を畳み終えたものとする。 */
function formsOf(
  count: number,
  openedIds: readonly number[] = [],
  foldedIds: readonly number[] = turnsOf(count).map((each) => each.id),
): readonly string[] {
  return turnStreamOf(turnsOf(count), new Set(openedIds), new Set(foldedIds)).map(
    (item) => item.form,
  )
}

describe("turnStreamOf", () => {
  it("やり取りが無ければ空", () => {
    expect(formsOf(0)).toEqual([])
  })

  it("最新と直前の2件は全文", () => {
    expect(formsOf(1)).toEqual(["full"])
    expect(formsOf(3)).toEqual(["full", "full", "full"])
  })

  it("それより古い分は畳む", () => {
    expect(formsOf(4)).toEqual(["folded", "full", "full", "full"])
    expect(formsOf(20).filter((form) => form === "folded")).toHaveLength(17)
  })

  it("開いた番号の古いやり取りは、閉じる行のある全文", () => {
    expect(formsOf(4, [0])).toEqual(["opened", "full", "full", "full"])
  })

  it("最新の3件と記録に無い番号は、開いた番号に入っていても変わらない", () => {
    expect(formsOf(4, [2, 99])).toEqual(["folded", "full", "full", "full"])
  })

  it("畳み終えていない古いやり取りは全文で、開いた番号に入っていても閉じる行を付けない", () => {
    expect(formsOf(5, [1], [0])).toEqual(["folded", "full", "full", "full", "full"])
  })

  it("並びは古い順のまま", () => {
    const items = turnStreamOf(turnsOf(4), new Set(), new Set())
    expect(items.map((item) => item.turn.id)).toEqual([0, 1, 2, 3])
  })
})
