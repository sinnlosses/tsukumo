// ターンの中断を送れるかの判定。

import type { PendingAsk } from "../../shared/session-driver/pending-ask.ts"
import type { TurnProgress } from "../../shared/session/turn-progress.ts"

/** 進行中で、質問の答え待ちでない。質問の間は SDK が答えを待って止まっているので、中断でなく答えを送る。 */
export function isTurnInterruptible(turn: TurnProgress, firstPending?: PendingAsk): boolean {
  return turn.kind === "running" && firstPending?.kind !== "question"
}
