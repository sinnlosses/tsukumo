import { describe, expect, it } from "vitest"

import {
  type FoldCandidate,
  foldableTurnIds,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-fold.ts"

const PAPER = { band: { top: 0, bottom: 400 }, scrollTop: 1000, lastTop: 1600 }

function candidate(turnId: number, top: number, height: number, held = false): FoldCandidate {
  return { turnId, top, bottom: top + height, held }
}

describe("foldableTurnIds", () => {
  it.each([
    ["読む範囲より上に出た", candidate(0, -300, 300), [0]],
    ["上端の端数だけが範囲に残る", candidate(0, -299.6, 300), [0]],
    ["上の端が範囲に掛かる", candidate(0, -100, 300), []],
    ["範囲の中に収まる", candidate(0, 50, 100), []],
    ["下の端が範囲に掛かる", candidate(0, 300, 300), []],
    ["範囲より下で、縮んでも末尾が今の位置より下", candidate(0, 400, 600), [0]],
    ["範囲より下で、縮むと末尾が今の位置より上", candidate(0, 400, 601), []],
    ["外に出ているが、フォーカスか選択が中にある", candidate(0, -300, 300, true), []],
  ] as const)("%s", (_label, only, expected) => {
    expect(foldableTurnIds([only], PAPER)).toEqual(expected)
  })

  it("下のやり取りは、先に選んだ分の縮みを足して見積もる", () => {
    const candidates = [candidate(0, 400, 400), candidate(1, 800, 400)]

    expect(foldableTurnIds(candidates, PAPER)).toEqual([0])
  })

  it("上のやり取りを畳んでも、下の見積もりは変わらない", () => {
    const candidates = [candidate(0, -900, 900), candidate(1, 400, 600)]

    expect(foldableTurnIds(candidates, PAPER)).toEqual([0, 1])
  })
})
