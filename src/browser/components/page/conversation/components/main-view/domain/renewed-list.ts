// 会話の更新の一覧（`MainViewTurn.renewed`）を、行の並びと畳み方に分ける。
// お願いのある行は開いて出し、お願いの無い会話は数だけの畳んだ1行にする。

import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import type { FinishedConversation } from "../../../../../../../shared/session/session-record.ts"
import { isBlankText } from "../../../../../../../shared/utils/blank-text.ts"

export type RenewedRow = {
  readonly sessionId: SessionId
  /** 切り替え画面と同じ短縮ID。 */
  readonly shortId: string
  readonly taskId: string
  readonly name: string
  /** お願いの本文。お願いの無い会話は空。 */
  readonly favor: string
}

/**
 * 一覧の出し方。
 * `quiet` はお願いが1件も無いとき（見出しを出さず、畳んだ1行だけにする）。
 * `listed` はお願いのある行（古い順）と、お願いの無い会話（古い順。畳んだ行の中に入れる）。
 */
export type RenewedList =
  | { readonly kind: "none" }
  | { readonly kind: "quiet"; readonly total: number; readonly quiet: readonly RenewedRow[] }
  | {
      readonly kind: "listed"
      readonly total: number
      readonly withFavor: readonly RenewedRow[]
      readonly quiet: readonly RenewedRow[]
    }

export function renewedListOf(
  past: readonly FinishedConversation[],
  shortIds: ReadonlyMap<string, string>,
): RenewedList {
  const rows = past.map((finished): RenewedRow => ({
    sessionId: finished.sessionId,
    shortId: shortIds.get(finished.sessionId) ?? "",
    taskId: finished.task.id,
    name: finished.task.name,
    favor: isBlankText(finished.favor) ? "" : finished.favor.trim(),
  }))
  if (rows.length === 0) {
    return { kind: "none" }
  }
  const withFavor = rows.filter((row) => row.favor !== "")
  const quiet = rows.filter((row) => row.favor === "")
  return withFavor.length === 0
    ? { kind: "quiet", total: rows.length, quiet }
    : { kind: "listed", total: rows.length, withFavor, quiet }
}
