// 狭い画面の立ち絵の箱（124×150px）の中に置く、左上の席を出すかどうかの判定。

import type { FaceAt } from "../../../../../../../shared/character-pack/character-definition.ts"

const PORTRAIT_BOX = { width: 124, height: 150 }
const TOP_LEFT_SEAT_BOX = { left: -4, top: 2, width: 50, height: 52 }

/** 左上の席を出さないとき true。`faceAt` はパックが持つ顔の位置（無ければ `undefined`）。 */
export function topLeftSeatYields(faceAt?: FaceAt): boolean {
  if (faceAt === undefined) {
    return false
  }
  const x = faceAt.x * PORTRAIT_BOX.width
  const y = faceAt.y * PORTRAIT_BOX.height
  return (
    x >= TOP_LEFT_SEAT_BOX.left &&
    x <= TOP_LEFT_SEAT_BOX.left + TOP_LEFT_SEAT_BOX.width &&
    y >= TOP_LEFT_SEAT_BOX.top &&
    y <= TOP_LEFT_SEAT_BOX.top + TOP_LEFT_SEAT_BOX.height
  )
}
