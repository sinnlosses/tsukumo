// 部屋の状態の語（`RoomStatus`）の判定。語ごとの記号と字は `ROOM_STATUS_MARKS`。

import type { RoomStatus } from "../../../../lib/grid-key.ts"
import type { TurnResult } from "./turn-result.ts"

/**
 * 状態の語。上の条件が先。答え待ち → 作業中 → 失敗 → 完了・止めた → なし。
 * お伺いの無い答え待ち（問いを返して閉じたやり取り）とレポートの無いやり取りは `none`。
 */
export function roomStatusOf(input: {
  readonly pendingActive: boolean
  readonly newestResult: TurnResult
}): RoomStatus {
  if (input.pendingActive) {
    return "awaiting-answer"
  }
  switch (input.newestResult) {
    case "working":
    case "failed":
    case "done":
    case "stopped":
      return input.newestResult
    case "awaiting-answer":
    case "no-report":
      return "none"
  }
}
