// 仕事のセッションの会話の画面がいまどの局面にあるか（`ConversationMoment`）。セッションの状態から導くだけで、別の状態は持たない。

import { isBlankText } from "../utils/blank-text.ts"
import type { SessionRecord } from "./session-record.ts"
import type { SessionState } from "./session-state.ts"

/** 駆動を起こし直すコマンドを断るべきか。ターンが進行中か、委譲先（`backgroundTasks`）が動いている間は断る。 */
export function restartRefused(state: SessionState): boolean {
  return state.turn.kind === "running" || state.backgroundTasks.length > 0
}

/**
 * 局面。中身は始め方の一覧（`greet`）・働くあいだのカード（`work` / `ask`）・レポート（`deliver` / `stumble`）の3つ。
 * `ask` は `work` のうち答え待ちがあるもの、`stumble` は `deliver` のうち失敗かセッションの終わりで閉じたもの。
 */
export type ConversationMoment = "greet" | "work" | "ask" | "deliver" | "stumble"

export function conversationMoment(state: SessionState): ConversationMoment {
  if (!isExchangeClosed(state)) {
    return state.pending.length > 0 ? "ask" : "work"
  }
  if (!hasExchange(state)) {
    return "greet"
  }
  const failed = state.turn.kind === "finished" && state.turn.ending.kind === "failed"
  return failed || state.endedReason !== undefined ? "stumble" : "deliver"
}

/**
 * いちばん新しいやり取りが閉じているか。
 * ターンが `running` でなく、バックグラウンドタスクも残っていないときだけ true。
 * どちらかが残っているあいだは、次の合図で続きのターンが始まり、いま最後の `report` が中間レポートへ回るかもしれない。
 */
export function isExchangeClosed(state: SessionState): boolean {
  return !restartRefused(state)
}

/**
 * やり取りが1件でもあるか。依頼が無くても、メインビューに出るものがあれば数える
 * （セッションの途中から追い始めたときは、最初の依頼より前の記録だけがある）。
 * 表示の導出を呼ばず、記録の種類と書きかけの本文だけで数える。`work-plan`・`lane-work-plan` は数えない。
 */
function hasExchange(state: SessionState): boolean {
  return state.records.some(countsAsExchange) || !isBlankText(state.partialUtterance)
}

function countsAsExchange(record: SessionRecord): boolean {
  switch (record.kind) {
    case "request":
    case "aside":
    case "report":
    case "detail":
    case "question":
    case "turn-failure":
    case "turn-interrupted":
    case "tool":
      return true
    case "speech":
      return record.answersAside
    case "work-plan":
    case "lane-work-plan":
    case "lanes-carried":
    case "reaction":
    case "compact-boundary":
    case "conversation-renewed":
      return false
  }
}
