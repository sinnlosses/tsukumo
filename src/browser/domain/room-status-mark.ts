// 部屋の状態の語（`RoomStatus`）ごとの記号と字の表。
// タブの題の印とセッションのサイドバーの行が同じ語と記号を使い、やり取りの結果の印（`TURN_RESULT_MARKS`）も共通の4つをここから引く。

import type { RoomStatus } from "../../shared/session/conversation-moment.ts"

/** 印を出す語ごとの記号と字。答え待ち（お伺いがある）の「●」はやり取りの結果の印「?」とは別で、前から変わらない。 */
export const ROOM_STATUS_MARKS = {
  "awaiting-answer": { mark: "●", label: "答え待ち" },
  working: { mark: "…", label: "作業中" },
  failed: { mark: "✕", label: "失敗" },
  done: { mark: "✓", label: "完了" },
  stopped: { mark: "‖", label: "止めた" },
} as const satisfies Record<
  Exclude<RoomStatus, "none">,
  { readonly mark: string; readonly label: string }
>
