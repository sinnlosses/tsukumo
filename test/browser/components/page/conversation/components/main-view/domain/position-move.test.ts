import { describe, expect, it } from "vitest"

import {
  paperStageOf,
  positionMoveOf,
  type PositionCause,
  type PositionMotion,
  type PositionMove,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import type { ReaderPlace } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/reader-place.ts"

const TAIL = { kind: "tail" } as const satisfies ReaderPlace
const ABOVE = { kind: "above", countWhenLeft: 3, newest: "above" } as const satisfies ReaderPlace

const GLIDE = { kind: "follow-tail", pace: "gliding" } as const satisfies PositionMove
const JUMP = { kind: "follow-tail", pace: "instant" } as const satisfies PositionMove
const HOLD = { kind: "hold" } as const satisfies PositionMove
const HEAD = { kind: "to-head", turnId: 7, swap: "instant" } as const satisfies PositionMove
const FADE = { kind: "to-head", turnId: 7, swap: "fade" } as const satisfies PositionMove

type Row = readonly [
  scene: string,
  cause: PositionCause,
  motion: PositionMotion,
  tail: PositionMove,
  above: PositionMove,
]

const ROWS: readonly Row[] = [
  ["作業中の画面を開いた", { kind: "opened" }, "animated", JUMP, JUMP],
  ["この画面から依頼を送った", { kind: "started", by: "here" }, "animated", JUMP, JUMP],
  [
    "ほかから新しいやり取りが始まった",
    { kind: "started", by: "elsewhere" },
    "animated",
    GLIDE,
    HOLD,
  ],
  ["続きのターンが始まった", { kind: "resumed" }, "animated", GLIDE, HOLD],
  ["途中で中身が増えた", { kind: "grew" }, "animated", GLIDE, HOLD],
  ["読む面の高さが変わった", { kind: "resized" }, "animated", JUMP, HOLD],
  ["完了した", { kind: "closed", turnId: 7, headDistancePx: 500 }, "animated", FADE, HOLD],
  [
    "完了したが、位置が動かない",
    { kind: "closed", turnId: 7, headDistancePx: 0 },
    "animated",
    HEAD,
    HOLD,
  ],
  ["選んで移った", { kind: "travelled", turnId: 7 }, "animated", HEAD, HEAD],
  ["やり取りを開閉した", { kind: "toggled" }, "animated", HOLD, HOLD],
  ["動きを減らす設定で中身が増えた", { kind: "grew" }, "reduced", JUMP, HOLD],
  ["動きを減らす設定で続きが始まった", { kind: "resumed" }, "reduced", JUMP, HOLD],
  [
    "動きを減らす設定で完了した",
    { kind: "closed", turnId: 7, headDistancePx: 500 },
    "reduced",
    HEAD,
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
  it("働くあいだは追従し、答え待ちなら札の送りに任せ、閉じていれば動かさない", () => {
    expect(paperStageOf({ leaving: false, moment: "work" })).toBe("following")
    expect(paperStageOf({ leaving: false, moment: "ask" })).toBe("asking")
    expect(paperStageOf({ leaving: false, moment: "deliver" })).toBe("resting")
    expect(paperStageOf({ leaving: false, moment: "stumble" })).toBe("resting")
  })

  it("閉じる直前の姿を描いているあいだは、答え待ちで閉じても、消えている途中とみなす", () => {
    expect(paperStageOf({ leaving: true, moment: "ask" })).toBe("leaving")
  })
})
