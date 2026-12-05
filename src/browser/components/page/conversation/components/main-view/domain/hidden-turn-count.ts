// やり取りの並びに出していないやり取りの数。やり取りの列と引き出しの「やり取り」の先頭の1行が出す。

import type { SessionRecord } from "../../../../../../../shared/session/session-record.ts"

/**
 * 集計期間から外したターンの数（`SessionState.droppedTurnCount`）に、記録にあって並びに無い依頼の数を足す。
 * 後ろの項は、記録の集計期間がメインビューの集計期間より広い雑談でだけ 1 以上になる。
 */
export function hiddenTurnCount(
  droppedTurnCount: number,
  records: readonly SessionRecord[],
  shownTurnIds: readonly number[],
): number {
  const shown = new Set(shownTurnIds)
  const unshownRequests = records.filter(
    (record) => record.kind === "request" && !shown.has(record.turnId),
  )
  return droppedTurnCount + unshownRequests.length
}
