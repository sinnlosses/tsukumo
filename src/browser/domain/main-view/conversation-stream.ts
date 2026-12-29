// 選んだやり取り1つの記録を、会話の流れの行の並びに変える。
// 並べる鍵は記録の位置で、時刻では並べ直さない。時刻は行の脇に出すためだけに添える。

import { recordTimeAt, type SessionRecord } from "../../../shared/session/session-record.ts"
import type { Turn, TurnRest } from "../../../shared/session/turn.ts"
import type { RecordPosition } from "./main-view-shape.ts"

type RecordOf<K extends SessionRecord["kind"]> = Extract<SessionRecord, { readonly kind: K }>

/**
 * 会話の流れの1行。
 *
 * - `post`: 右寄せの投稿（依頼・補足）
 * - `say`: 左寄せの行（セリフ・反応）
 * - `step`: フェーズの札（ワークプランの記録・中間の本文）
 * - `question`: 答え終わった質問の記録
 * - `report`: 最終レポートの紙
 * - `failure`: ターンの末尾の失敗・中断の表示
 *
 * `at` は行の脇に出す時刻（エポックミリ秒）。時刻を持たない記録と、時刻が分からない記録（`restored`）は付けない。
 */
export type ConversationStreamRow =
  | {
      readonly kind: "post"
      readonly origin: "request"
      readonly record: RecordOf<"request">
      readonly at?: number
    }
  | {
      readonly kind: "post"
      readonly origin: "aside"
      readonly record: RecordOf<"aside">
      readonly position: RecordPosition
      readonly at?: number
    }
  | {
      readonly kind: "say"
      readonly origin: "speech" | "reaction"
      readonly record: RecordOf<"speech"> | RecordOf<"reaction">
      /** そのやり取りのセリフ（反応を含む）の中の位置。`turnSpeeches` の `speeches` の添字と同じ。 */
      readonly speechIndex: number
      readonly at?: number
    }
  | {
      readonly kind: "step"
      readonly record: RecordOf<"work-plan"> | RecordOf<"lane-work-plan"> | RecordOf<"detail">
      readonly position: RecordPosition
      readonly at?: number
    }
  | { readonly kind: "question"; readonly record: RecordOf<"question"> }
  | { readonly kind: "report"; readonly record: RecordOf<"report">; readonly at?: number }
  | {
      readonly kind: "failure"
      readonly record: RecordOf<"turn-failure"> | RecordOf<"turn-interrupted">
    }

/**
 * やり取り1つ（{@link Turn}）の記録を、記録の位置の順のまま流れの行にする。
 * 依頼で始まるやり取りは、依頼が先頭の投稿の行になる。
 * `tool` と圧縮の区切りは流れに出さない（ツールは進行の帯が持つ）。
 */
export function conversationStreamRows(
  turn: Turn<SessionRecord>,
): readonly ConversationStreamRow[] {
  let spoken = 0
  const rows = turn.records.flatMap((record, position) => {
    const row = rowOf(record, position, spoken)
    if (record.kind === "speech" || record.kind === "reaction") {
      spoken += 1
    }
    return row
  })
  return turn.kind === "request"
    ? [
        {
          kind: "post",
          origin: "request",
          record: turn.request,
          ...timeOf(turn.request.time),
        },
        ...rows,
      ]
    : rows
}

function rowOf(
  record: TurnRest<SessionRecord>,
  position: RecordPosition,
  speechIndex: number,
): readonly ConversationStreamRow[] {
  switch (record.kind) {
    case "aside":
      return [{ kind: "post", origin: "aside", record, position, ...timeOf(record.time) }]
    case "speech":
    case "reaction":
      return [{ kind: "say", origin: record.kind, record, speechIndex, ...timeOf(record.time) }]
    case "work-plan":
    case "lane-work-plan":
      return [{ kind: "step", record, position, ...timeOf(record.time) }]
    case "detail":
      return [{ kind: "step", record, position }]
    case "question":
      return [{ kind: "question", record }]
    case "report":
      return [{ kind: "report", record, ...timeOf(record.time) }]
    case "turn-failure":
    case "turn-interrupted":
      return [{ kind: "failure", record }]
    case "tool":
    case "lanes-carried":
    case "compact-boundary":
    case "conversation-renewed":
      return []
  }
}

function timeOf(time: Parameters<typeof recordTimeAt>[0]): { readonly at?: number } {
  const at = recordTimeAt(time)
  return at === undefined ? {} : { at }
}
