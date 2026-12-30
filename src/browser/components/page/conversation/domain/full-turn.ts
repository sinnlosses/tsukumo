// メインビューで全文のまま残すやり取りの件数。

/** 全文で残す件数（最新と直前の2件）。 */
export const FULL_TURN_COUNT = 3

/** 全文で残す件数より古い分。`turnIds` は古い順。 */
export function turnIdsBeforeFull(turnIds: readonly number[]): readonly number[] {
  return turnIds.slice(0, -FULL_TURN_COUNT)
}
