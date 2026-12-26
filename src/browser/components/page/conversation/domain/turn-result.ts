// 集計期間の中のやり取りごとの結果（`TurnResult`）の並び。やり取りの本文と、いちばん新しいやり取りの局面から導くだけで、状態は持たない。

import {
  closedTurnResultOf,
  type ConversationMoment,
  turnResultAt,
  type TurnResult,
} from "../../../../../shared/session/conversation-moment.ts"
import type {
  MainViewStepBody,
  MainViewTurn,
} from "../../../../domain/main-view/main-view-shape.ts"

type MainViewTextBody = Extract<MainViewStepBody, { readonly kind: "text" }>

/**
 * `turns` と同じ並びで、やり取りごとの結果を返す。
 * `newestMoment` はいちばん新しいやり取りの局面（`conversationMoment`）で、それより前のやり取りは閉じている。
 */
export function turnResultsOf(
  turns: readonly MainViewTurn[],
  newestMoment: ConversationMoment,
): readonly TurnResult[] {
  return turns.map((turn, index) =>
    index === turns.length - 1
      ? turnResultAt(newestMoment, closedResultOf(turn))
      : closedResultOf(turn),
  )
}

function closedResultOf(turn: MainViewTurn): TurnResult {
  const lastBody = turn.steps
    .map((step) => step.body)
    .findLast((body): body is MainViewTextBody => body.kind === "text")
  return closedTurnResultOf({
    failed: turn.failure.kind === "failed",
    lastBodyTask: lastBody?.task ?? "no-body",
  })
}
