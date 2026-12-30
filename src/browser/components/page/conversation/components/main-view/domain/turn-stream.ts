// メインビューに続けて並べるやり取りの並びと、1件ごとの形。

import type { MainViewTurn } from "../../../../../../domain/main-view/main-view-shape.ts"
import { FULL_TURN_COUNT } from "../../../domain/full-turn.ts"

/** `full` は全文、`opened` は閉じる行のある全文、`folded` は依頼と結論のカード。 */
export type TurnForm = "full" | "opened" | "folded"

export type TurnStreamItem = {
  readonly turn: MainViewTurn
  readonly form: TurnForm
}

/**
 * `turns` と戻り値は古い順。
 * @param foldedIds 畳み終えたやり取り。ここに無ければ、古くても全文のまま
 */
export function turnStreamOf(
  turns: readonly MainViewTurn[],
  openedIds: ReadonlySet<number>,
  foldedIds: ReadonlySet<number>,
): readonly TurnStreamItem[] {
  return turns.map((turn, index) => ({
    turn,
    form:
      index >= turns.length - FULL_TURN_COUNT || !foldedIds.has(turn.id)
        ? "full"
        : openedIds.has(turn.id)
          ? "opened"
          : "folded",
  }))
}
