// メインビューの位置を、何が起きたら誰をどう動かすか。

import type { ConversationMoment } from "../../../../../../../shared/session/conversation-moment.ts"
import type { ReaderPlace } from "./reader-place.ts"

/**
 * 位置を決める場面。
 * `following` は書いているあいだ（最終レポートのあとの続きのターンを含む）、`asking` は答え待ち（下端を見ている利用者の位置はお伺いの札の送りが決める）、
 * `leaving` は完了して、閉じる直前の姿をまだ描いているあいだ、`resting` は閉じたあと。
 */
export type PaperStage = "following" | "asking" | "leaving" | "resting"

/**
 * `opened` は作業中の画面を開いたとき、`resumed` は閉じたやり取りで続きのターンが始まったとき、`travelled` は利用者がやり取りを選んだとき、
 * `toggled` は利用者がやり取りを開閉したとき（目印は、押した行の位置に置いたそのやり取り）。
 * `started` の `by` は、新しいやり取りをこの画面から送ったか。
 * `headDistancePx` は今の位置から依頼の上端までの距離で、0 なら動かない。
 */
export type PositionCause =
  | { readonly kind: "opened" | "grew" | "resized" | "resumed" }
  | { readonly kind: "started"; readonly by: "here" | "elsewhere" }
  | { readonly kind: "closed"; readonly turnId: number; readonly headDistancePx: number }
  | { readonly kind: "travelled"; readonly turnId: number }
  | { readonly kind: "toggled" }

/** `reduced` は、動きを減らす設定か、ページが隠れているとき。 */
export type PositionMotion = "animated" | "reduced"

/** `to-head` は、そのやり取りの依頼の上端へ。`hold` は、読んでいる場所の目印を画面上の同じ位置に保つ。 */
export type PositionMove =
  | { readonly kind: "follow-tail"; readonly pace: "gliding" | "instant" }
  | { readonly kind: "to-head"; readonly turnId: number; readonly swap: "fade" | "instant" }
  | { readonly kind: "hold" }

export function paperStageOf(input: {
  readonly leaving: boolean
  readonly moment: ConversationMoment
}): PaperStage {
  if (input.leaving) {
    return "leaving"
  }
  switch (input.moment) {
    case "work":
      return "following"
    case "ask":
      return "asking"
    case "greet":
    case "deliver":
    case "stumble":
      return "resting"
  }
}

export function positionMoveOf(
  cause: PositionCause,
  reader: ReaderPlace,
  motion: PositionMotion,
): PositionMove {
  if (cause.kind === "opened" || (cause.kind === "started" && cause.by === "here")) {
    return { kind: "follow-tail", pace: "instant" }
  }
  if (cause.kind === "travelled") {
    return { kind: "to-head", turnId: cause.turnId, swap: "instant" }
  }
  if (cause.kind === "toggled" || reader.kind === "above") {
    return { kind: "hold" }
  }
  if (cause.kind === "closed") {
    return {
      kind: "to-head",
      turnId: cause.turnId,
      swap: motion === "animated" && cause.headDistancePx > 0 ? "fade" : "instant",
    }
  }
  return {
    kind: "follow-tail",
    pace: motion === "animated" && cause.kind !== "resized" ? "gliding" : "instant",
  }
}
