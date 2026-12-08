// 部屋の状態の語（`RoomStatus`）の判定と、語ごとの記号と字の表。
// タブの題の印と tsukumo-grid の格子のマスの頭・番号の札が同じ語と記号を使う。

import type { RoomStatus } from "../../../../lib/grid-key.ts"
import { TURN_RESULT_MARKS } from "./turn-result-mark.ts"
import type { TurnResult } from "./turn-result.ts"

/** 印を出す語ごとの記号と字。答え待ち（お伺いがある）の「●」はやり取りの結果の印「?」とは別で、前から変わらない。 */
export const ROOM_STATUS_MARKS = {
  "awaiting-answer": { mark: "●", label: "答え待ち" },
  working: TURN_RESULT_MARKS.working,
  failed: TURN_RESULT_MARKS.failed,
  done: TURN_RESULT_MARKS.done,
  stopped: TURN_RESULT_MARKS.stopped,
} as const satisfies Record<
  Exclude<RoomStatus, "none">,
  { readonly mark: string; readonly label: string }
>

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
