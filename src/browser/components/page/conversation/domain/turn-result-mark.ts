// やり取りの結果（`TurnResult`）を、やり取りの列が出す印と字の表。

import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import type { TurnResult } from "./turn-result.ts"

/**
 * 進み具合のプログレスバーの状態の印が言える状態。レポートの無いやり取りは帯がフェーズの進みから決めるか、出さないので入らない。
 * `background` はターンが終わってバックグラウンドタスクだけが残るときで、やり取りの列の印には無い。
 */
export type WorkStripResult = Exclude<TurnResult, "no-report"> | "background"

export const TURN_RESULT_MARKS = {
  done: ROOM_STATUS_MARKS.done,
  "awaiting-answer": { mark: "?", label: "答え待ち" },
  stopped: ROOM_STATUS_MARKS.stopped,
  failed: ROOM_STATUS_MARKS.failed,
  working: ROOM_STATUS_MARKS.working,
  "no-report": { mark: "–", label: "レポートなし" },
} as const satisfies Record<TurnResult, { readonly mark: string; readonly label: string }>
