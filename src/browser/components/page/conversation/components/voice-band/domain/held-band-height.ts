// 声の帯が保つ高さ。最新のやり取りの作業中は最も高かった帯の高さを下回らせず、
// セリフの長さが替わるたびにメインビューの下端（と下端に付いた「末尾へ」の口）が上下しないようにする。
// 作業中でないあいだ（迎える場面・レポート）は保たず、中身の高さのままにする。

/** 保っている高さと、それを測った作業中のやり取り。保っていなければ `turnId` を省く。 */
export type HeldBandHeight = {
  readonly turnId?: number
  readonly px: number
}

export const NOT_HELD = { px: 0 } as const satisfies HeldBandHeight

/** 作業中のやり取り `runningTurnId`（作業中でなければ省く）で帯の高さ `measuredPx` を測ったあとの高さ。 */
export function heldBandHeightAfter(
  previous: HeldBandHeight,
  measuredPx: number,
  runningTurnId?: number,
): HeldBandHeight {
  if (runningTurnId === undefined) {
    return NOT_HELD
  }
  if (previous.turnId !== runningTurnId || measuredPx > previous.px) {
    return { turnId: runningTurnId, px: measuredPx }
  }
  return previous
}
