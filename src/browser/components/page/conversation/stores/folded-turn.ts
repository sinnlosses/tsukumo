// 畳み終えたやり取りの番号。
// 番号はセッションごとに振るので、姿の世代（`session.generation`）つきで持つ。
// 世代が違えば、そのセッションの古いやり取りの全部が畳み終えたものとして読む。

import { create } from "zustand"

import { turnIdsBeforeFull } from "../domain/full-turn.ts"

type FoldedTurns = {
  readonly generation: number
  readonly turnIds: ReadonlySet<number>
}

type FoldedTurnsState = FoldedTurns & {
  readonly fold: (generation: number, turnIds: readonly number[]) => void
}

const NO_TURNS: ReadonlySet<number> = new Set()

export const useFoldedTurns = create<FoldedTurnsState>()((set) => ({
  generation: 0,
  turnIds: NO_TURNS,
  fold: (generation, turnIds) => {
    set((state) => ({
      generation,
      turnIds: new Set([
        ...(state.generation === generation ? state.turnIds : NO_TURNS),
        ...turnIds,
      ]),
    }))
  },
}))

/** @param turnIds 並んでいるやり取りの番号。古い順 */
export function foldedTurnIdsOf(
  folded: FoldedTurns,
  generation: number,
  turnIds: readonly number[],
): ReadonlySet<number> {
  return folded.generation === generation ? folded.turnIds : new Set(turnIdsBeforeFull(turnIds))
}
