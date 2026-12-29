// 上へ送って読んでいるあいだの「末尾へ」の口が持つ値。
// 末尾から離れたあとに増えた件数を「まだ見ていない新しい行」として数える。

import type { TailLeave } from "./reader-place.ts"

export type TailReturn =
  | { readonly kind: "none" }
  | { readonly kind: "away"; readonly unseen: number }

/** `active` でないあいだ（過去のやり取り・レポートを読んでいるあいだ）は出さない。 */
export function tailReturnOf(leave: TailLeave, count: number, active: boolean): TailReturn {
  if (!active || leave.kind === "tail") {
    return { kind: "none" }
  }
  return { kind: "away", unseen: Math.max(0, count - leave.countWhenLeft) }
}
