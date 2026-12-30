import { describe, expect, it } from "vitest"

import {
  placeAfterScroll,
  placeAtRest,
  type PaperScroll,
  type ReaderPlace,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reader-place.ts"

const TAIL = { kind: "tail" } as const satisfies ReaderPlace

function at(scrollTop: number, scrollHeight = 2000): PaperScroll {
  return { scrollHeight, scrollTop, clientHeight: 900 }
}

describe("書いているあいだに、末尾から離れているかの判定", () => {
  const now = { count: 10, newest: "reached" } as const

  it("上へ動いて下端から 120px を超えたら、そのときの件数を覚えて離れたとみなす", () => {
    expect(placeAfterScroll(TAIL, 1100, at(980), now)).toEqual(TAIL)
    expect(placeAfterScroll(TAIL, 1100, at(979), now)).toEqual({
      kind: "above",
      countWhenLeft: 10,
      newest: "reached",
    })
  })

  it("下端から離れていても、下へ動いている途中（滑らかな追従の最中）は離れたとみなさない", () => {
    expect(placeAfterScroll(TAIL, 100, at(400), now)).toEqual(TAIL)
  })

  it("離れているあいだは覚えた件数のまま、120px 以内に戻ったら末尾を見ているとみなす", () => {
    const above = { kind: "above", countWhenLeft: 10, newest: "above" } as const

    expect(placeAfterScroll(above, 400, at(600), { count: 14, newest: "reached" })).toEqual({
      kind: "above",
      countWhenLeft: 10,
      newest: "reached",
    })
    expect(placeAfterScroll(above, 600, at(1000), { count: 14, newest: "reached" })).toEqual(TAIL)
  })

  it("はみ出しが 240px より小さいときは、はみ出しの半分を超えて上へ送れば離れたとみなす", () => {
    expect(placeAfterScroll(TAIL, 90, at(0, 990), now)).toMatchObject({ kind: "above" })
    expect(placeAfterScroll(TAIL, 90, at(50, 990), now)).toEqual(TAIL)
  })
})

describe("閉じたあとの、末尾から離れているかの判定", () => {
  it("動いた向きによらず、下端からの距離だけで決める", () => {
    expect(placeAtRest(TAIL, at(400), { count: 10, newest: "reached" })).toEqual({
      kind: "above",
      countWhenLeft: 10,
      newest: "reached",
    })
    expect(placeAtRest(TAIL, at(1000), { count: 10, newest: "reached" })).toEqual(TAIL)
  })

  it("離れた時点の件数は覚えたまま、最新の依頼に届いているかだけを替える", () => {
    const above = { kind: "above", countWhenLeft: 6, newest: "reached" } as const

    expect(placeAtRest(above, at(100), { count: 10, newest: "above" })).toEqual({
      kind: "above",
      countWhenLeft: 6,
      newest: "above",
    })
  })
})
