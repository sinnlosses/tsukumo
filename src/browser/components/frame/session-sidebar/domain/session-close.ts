// 「閉じる」の前に確認を挟む状態と、確認に出す注意の文。

import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"

/** 空なら、確認なしで閉じてよい。 */
export function closeAlertOf(status: RoomStatus): string {
  switch (status) {
    case "awaiting-answer":
      return "答え待ちの問いがある。閉じると、答えないまま終わる。"
    case "working":
      return "作業の途中。閉じると、いまの作業がそこで止まる。"
    case "failed":
    case "done":
    case "stopped":
    case "none":
      return ""
  }
}
