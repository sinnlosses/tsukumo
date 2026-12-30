// 上へ送って読んでいるあいだの、下端の矢印の口が持つ値。
// 作業中は、末尾から離れたあとに増えた件数を「まだ見ていない新しい行」として数える。

import type { ReaderPlace } from "./reader-place.ts"

/** `away` は末尾へ、`newest` は最新のやり取りの依頼の上端へ移る口。 */
export type TailReturn =
  | { readonly kind: "none" }
  | { readonly kind: "away"; readonly unseen: number }
  | { readonly kind: "newest" }

export function tailReturnOf(reader: ReaderPlace, count: number, working: boolean): TailReturn {
  if (reader.kind === "tail") {
    return { kind: "none" }
  }
  if (working) {
    return { kind: "away", unseen: Math.max(0, count - reader.countWhenLeft) }
  }
  return { kind: reader.newest === "above" ? "newest" : "none" }
}
