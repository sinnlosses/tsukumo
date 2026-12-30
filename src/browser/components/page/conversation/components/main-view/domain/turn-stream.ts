// メインビューに続けて並べるやり取りの並びと、1件ごとの形。

import type { MainViewTurn } from "../../../../../../domain/main-view/main-view-shape.ts"

/** `full` は全文、`opened` は閉じる行のある全文、`folded` は依頼と結論のカード。 */
export type TurnForm = "full" | "opened" | "folded"

export type TurnStreamItem = {
  readonly turn: MainViewTurn
  readonly form: TurnForm
}

/** 全文で残す件数（最新と直前の2件）。 */
const FULL_TURN_COUNT = 3

/** `turns` と戻り値は古い順。 */
export function turnStreamOf(
  turns: readonly MainViewTurn[],
  openedIds: ReadonlySet<number>,
): readonly TurnStreamItem[] {
  return turns.map((turn, index) => ({
    turn,
    form:
      index >= turns.length - FULL_TURN_COUNT
        ? "full"
        : openedIds.has(turn.id)
          ? "opened"
          : "folded",
  }))
}
