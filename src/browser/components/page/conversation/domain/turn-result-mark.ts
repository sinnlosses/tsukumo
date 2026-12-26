// やり取りの結果（`TurnResult`）を、やり取りの列が出す印と字の表。

import type { TurnResult } from "../../../../../shared/session/conversation-moment.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"

export const TURN_RESULT_MARKS = {
  done: ROOM_STATUS_MARKS.done,
  "awaiting-answer": { mark: "?", label: "答え待ち" },
  stopped: ROOM_STATUS_MARKS.stopped,
  failed: ROOM_STATUS_MARKS.failed,
  working: ROOM_STATUS_MARKS.working,
  "no-report": { mark: "–", label: "レポートなし" },
} as const satisfies Record<TurnResult, { readonly mark: string; readonly label: string }>
