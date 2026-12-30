// 会話の流れの下端に浮く口。いま見えている範囲の外で起きたことを1つだけ選ぶ。

import type { TailReturn } from "./tail-return.ts"

/** 「お伺い ↓」と矢印の口（末尾へ・最新へ）を、同時に出さず1つにまとめる。 */
export type StreamFloat =
  | { readonly kind: "none" }
  | { readonly kind: "inquiry" }
  | { readonly kind: "tail"; readonly unseen: number }
  | { readonly kind: "newest" }

export type StreamFloatInput = {
  /** 答え待ちのお伺いがあり、そのカードが見える範囲の外にあるか。 */
  readonly inquiryOutOfSight: boolean
  readonly tail: TailReturn
}

/** お伺いのカードが見える範囲の外にあるときは、答えを待たせている用件を先に出す。 */
export function streamFloatOf(input: StreamFloatInput): StreamFloat {
  if (input.inquiryOutOfSight) {
    return { kind: "inquiry" }
  }
  return input.tail.kind === "away" ? { kind: "tail", unseen: input.tail.unseen } : input.tail
}
