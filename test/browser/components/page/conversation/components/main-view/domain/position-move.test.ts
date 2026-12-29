import { describe, expect, it } from "vitest"

import {
  paperStageOf,
  positionMoveOf,
  type PositionCause,
  type PositionMotion,
  type PositionMove,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import type { ReaderPlace } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reader-place.ts"
import type { ReadingAnchor } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reading-anchor.ts"

const ANCHOR = {
  kind: "mark",
  target: { kind: "stream-row", row: "say:0" },
  offsetPx: 40,
} as const satisfies ReadingAnchor
const TAIL = { kind: "tail" } as const satisfies ReaderPlace
const ABOVE = { kind: "above", anchor: ANCHOR, countWhenLeft: 3 } as const satisfies ReaderPlace

const GLIDE = { kind: "follow-tail", pace: "gliding" } as const satisfies PositionMove
const JUMP = { kind: "follow-tail", pace: "instant" } as const satisfies PositionMove
const HOLD = { kind: "hold", anchor: ANCHOR } as const satisfies PositionMove

type Row = readonly [
  scene: string,
  cause: PositionCause,
  motion: PositionMotion,
  tail: PositionMove,
  above: PositionMove,
]

const ROWS: readonly Row[] = [
  ["依頼を送った", { kind: "opened" }, "animated", JUMP, JUMP],
  ["途中で中身が増えた", { kind: "grew" }, "animated", GLIDE, HOLD],
  ["読む面の高さが変わった", { kind: "resized" }, "animated", JUMP, HOLD],
  [
    "完了した",
    { kind: "closed", headDistancePx: 500 },
    "animated",
    { kind: "to-head", swap: "fade" },
    HOLD,
  ],
  [
    "完了したが、位置が動かない",
    { kind: "closed", headDistancePx: 0 },
    "animated",
    { kind: "to-head", swap: "instant" },
    HOLD,
  ],
  ["動きを減らす設定で中身が増えた", { kind: "grew" }, "reduced", JUMP, HOLD],
  [
    "動きを減らす設定で完了した",
    { kind: "closed", headDistancePx: 500 },
    "reduced",
    { kind: "to-head", swap: "instant" },
    HOLD,
  ],
]

describe("位置の動かし方", () => {
  it.each(ROWS)("%s", (_scene, cause, motion, tail, above) => {
    expect(positionMoveOf(cause, TAIL, motion)).toEqual(tail)
    expect(positionMoveOf(cause, ABOVE, motion)).toEqual(above)
  })
})

describe("位置を決める場面", () => {
  it("働くあいだの中身でだけ、答え待ちなら札の送りに任せ、ほかは追従する", () => {
    const stageOf = (working: boolean, moment: "work" | "ask" | "deliver"): string =>
      paperStageOf({ leaving: false, working, moment })
    expect(stageOf(true, "work")).toBe("following")
    expect(stageOf(true, "ask")).toBe("asking")
    expect(stageOf(false, "work")).toBe("resting")
    expect(stageOf(false, "deliver")).toBe("resting")
  })

  it("閉じる直前の姿を描いているあいだは、答え待ちで閉じても、消えている途中とみなす", () => {
    expect(paperStageOf({ leaving: true, working: true, moment: "ask" })).toBe("leaving")
  })
})
