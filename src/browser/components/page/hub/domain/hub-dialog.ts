// ハブのページで開いているダイアログ1つと、確認のダイアログの語。
// 追加の欄の値と削除の段は、開いているあいだだけ描くダイアログの部品が持つ。

import type { RoomStatus } from "../../../../../shared/session/conversation-moment.ts"
import type { HubRowKey, HubWorktreeRef } from "./hub-snapshot.ts"

/** 群の見出しの「＋」は、そのリポジトリを選んだ「新しい作業ツリー」の形で開く。 */
export type AddRoomStart =
  | { readonly kind: "default" }
  | { readonly kind: "repository"; readonly path: string }

export type RoomConfirmOperation = "restart" | "stop"

/** 部屋を止める・起こし直す前の確認。注意の帯は開くかを決めたときの部屋の語から写す。 */
export type RoomConfirmDialog = {
  readonly kind: "room-confirm"
  readonly rowKey: HubRowKey
  readonly operation: RoomConfirmOperation
  readonly child: number
  readonly room: string
  readonly worktree: string
  readonly alert: string
}

export type HubDialog =
  | { readonly kind: "none" }
  | { readonly kind: "add-room"; readonly start: AddRoomStart }
  | RoomConfirmDialog
  | { readonly kind: "worktree-remove"; readonly worktree: HubWorktreeRef }
  | { readonly kind: "stop-all" }

/** 確認の注意の帯。止めると失うものがある部屋の語だけを持ち、この表に無い語の部屋はすぐ送る。 */
export const ROOM_CONFIRM_ALERTS = {
  "awaiting-answer": "答え待ちの質問がある。止めると、答えるまで先へ進まない。",
  working: "作業の途中。止めると、いまの作業がそこで止まる。",
} as const satisfies Partial<Record<RoomStatus, string>>

export const ROOM_RECORD_NOTE =
  "会話の記録は残る。同じ作業ツリーで起こし直した部屋の「セッション」の一覧から続きを開ける。作業ツリーは消さない。"

export const ROOM_CONFIRM_VERBS = {
  restart: "起こし直す",
  stop: "止める",
} as const satisfies Record<RoomConfirmOperation, string>
