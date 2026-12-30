// 立ち絵が見せる表情を選ぶ。
// 留めた行があれば、その行の表情を当てる。無ければ最新のやり取りの表情。

import type { Expression } from "../../../../../../../shared/character-pack/expression.ts"
import type { ShownReaction } from "../../../../../../../shared/session/shown-reaction.ts"
import type { Speech } from "../../../../../../../shared/session/turn-speech.ts"
import {
  pinnedSpeechOf,
  resolvePinnedSpeech,
  type PinnedSpeech,
  type ViewedSpeech,
} from "../../../domain/pinned-speech.ts"

export type ViewedSpeechInput = {
  readonly speechExpression: Expression
  readonly latestReaction: ShownReaction
  readonly viewed: ViewedSpeech
  readonly speechesOfTurn: Parameters<typeof resolvePinnedSpeech>[1]
}

export type ViewedSpeechResult = {
  readonly expression: Expression
  /** 留めた行のセリフ。 */
  readonly pinnedSpeech?: Speech
  /** 留めた行の位置。 */
  readonly pinned?: PinnedSpeech
}

export function viewedSpeechOf(input: ViewedSpeechInput): ViewedSpeechResult {
  const { speechExpression, latestReaction, viewed } = input
  const currentExpression =
    latestReaction.kind === "shown" ? latestReaction.line.expression : speechExpression
  const pinnedSpeech = resolvePinnedSpeech(viewed, input.speechesOfTurn)
  // 失効した印を古い行に残すと、表情（最新に戻る）と印の位置が食い違う。
  const pinned = pinnedSpeech === undefined ? undefined : pinnedSpeechOf(viewed)
  return {
    expression: pinnedSpeech?.expression ?? currentExpression,
    pinnedSpeech,
    pinned,
  }
}
