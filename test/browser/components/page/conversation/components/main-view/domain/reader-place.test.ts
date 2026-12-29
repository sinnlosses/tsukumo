import { describe, expect, it } from "vitest"

import {
  leaveAfterScroll,
  type PaperScroll,
  type TailLeave,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reader-place.ts"

const TAIL = { kind: "tail" } as const satisfies TailLeave

function at(scrollTop: number, scrollHeight = 2000): PaperScroll {
  return { scrollHeight, scrollTop, clientHeight: 900 }
}

describe("末尾から離れているかの判定", () => {
  it("上へ動いて下端から 120px を超えたら、そのときの件数を覚えて離れたとみなす", () => {
    expect(leaveAfterScroll(TAIL, 1100, at(980), 10)).toEqual(TAIL)
    expect(leaveAfterScroll(TAIL, 1100, at(979), 10)).toEqual({ kind: "above", countWhenLeft: 10 })
  })

  it("下端から離れていても、下へ動いている途中（滑らかな追従の最中）は離れたとみなさない", () => {
    expect(leaveAfterScroll(TAIL, 100, at(400), 10)).toEqual(TAIL)
  })

  it("離れているあいだは覚えた件数のまま、120px 以内に戻ったら末尾を見ているとみなす", () => {
    const above = { kind: "above", countWhenLeft: 10 } as const

    expect(leaveAfterScroll(above, 400, at(600), 14)).toEqual(above)
    expect(leaveAfterScroll(above, 600, at(1000), 14)).toEqual(TAIL)
  })

  it("はみ出しが 240px より小さいときは、はみ出しの半分を超えて上へ送れば離れたとみなす", () => {
    expect(leaveAfterScroll(TAIL, 90, at(0, 990), 10)).toEqual({ kind: "above", countWhenLeft: 10 })
    expect(leaveAfterScroll(TAIL, 90, at(50, 990), 10)).toEqual(TAIL)
  })
})
