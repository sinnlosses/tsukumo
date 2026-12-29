// メインビューの位置を、何が起きたら誰をどう動かすか。

import type { ConversationMoment } from "../../../../../../../shared/session/conversation-moment.ts"
import type { ReaderPlace } from "./reader-place.ts"
import type { ReadingAnchor } from "./reading-anchor.ts"

/**
 * 位置を決める場面。
 * `following` は書いているあいだ、`asking` は答え待ち（位置はお伺いの札の送りが決める）、
 * `leaving` は完了して、閉じる直前の姿をまだ描いているあいだ、`resting` は完了のあとと過去のやり取り。
 */
export type PaperStage = "following" | "asking" | "leaving" | "resting"

/** `opened` は別のやり取りへ替わったとき。`headDistancePx` は今の位置から頭までの距離で、0 なら動かない。 */
export type PositionCause =
  | { readonly kind: "opened" | "grew" | "resized" }
  | { readonly kind: "closed"; readonly headDistancePx: number }

/** `reduced` は、動きを減らす設定か、ページが隠れているとき。 */
export type PositionMotion = "animated" | "reduced"

export type PositionMove =
  | { readonly kind: "follow-tail"; readonly pace: "gliding" | "instant" }
  | { readonly kind: "to-head"; readonly swap: "fade" | "instant" }
  | { readonly kind: "hold"; readonly anchor: ReadingAnchor }

export function paperStageOf(input: {
  readonly leaving: boolean
  readonly working: boolean
  readonly moment: ConversationMoment
}): PaperStage {
  if (input.leaving) {
    return "leaving"
  }
  if (!input.working) {
    return "resting"
  }
  return input.moment === "ask" ? "asking" : "following"
}

export function positionMoveOf(
  cause: PositionCause,
  reader: ReaderPlace,
  motion: PositionMotion,
): PositionMove {
  if (cause.kind === "opened") {
    return { kind: "follow-tail", pace: "instant" }
  }
  if (reader.kind === "above") {
    return { kind: "hold", anchor: reader.anchor }
  }
  if (cause.kind === "closed") {
    return {
      kind: "to-head",
      swap: motion === "animated" && cause.headDistancePx > 0 ? "fade" : "instant",
    }
  }
  return {
    kind: "follow-tail",
    pace: motion === "animated" && cause.kind === "grew" ? "gliding" : "instant",
  }
}
