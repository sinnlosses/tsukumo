// claude が依頼なしで自分で始めたターンに、続きのターンの始まり（`turn-resumed`）を補う。
//
// バックグラウンドタスクが終わると、claude は依頼を待たずに続きを報告するターンを始める。
// SDK はそのターンの頭に依頼に当たるメッセージを流さない（実測: `task_notification` → `init` → `assistant` → `result`。`result` の `origin` が `task-notification`）。
// 何も補わないと、畳み込みは前のターンを `finished` のまま持ち続け、帯は「依頼待ち」、吹き出しは前のターンのセリフに続けて登録する。
//
// 合図は「ターンの外で `init` が届いた」こと。
// `init`（`session-info`）はターンの頭に毎回届くので、依頼（`request` / `aside` / `turn-started`）でターンを開いていないのに届いたら、claude が自分でターンを始めたと分かる。
// `result` の `origin` は使わない。届くのはターンの終わりで、始まりには間に合わない。
//
// 最初のターンより前の `init` では補わない。
// 起こした直後に `init` が届く経路を実測では見ていないが、届いたら「作業中」のまま終わりが来ない。

import type { SessionEvent } from "../../../shared/session/session-event.ts"

/**
 * `onEvent` を包み、claude が自分で始めたターンの頭に `turn-resumed` を1つ挟んでから流す関数を返す。
 * 駆動の送り出す全イベント（依頼も SDK 由来も）をこれに通すこと。
 * 依頼で開いたターンを見ていないと、その `init` を「ターンの外」と取り違える。
 */
export function withSelfStartedTurns(
  onEvent: (event: SessionEvent) => void,
): (event: SessionEvent) => void {
  let position: TurnPosition = "before-first-turn"

  return (event) => {
    if (event.kind === "session-info" && position === "between-turns") {
      position = "in-turn"
      onEvent({ kind: "turn-resumed" })
    }
    position = nextPosition(position, event)
    onEvent(event)
  }
}

/**
 * いまターンの中に居るか。
 * `before-first-turn` を `between-turns` と分けるのは、最初の依頼より前に届いた `init` で補わないため。
 */
type TurnPosition = "before-first-turn" | "in-turn" | "between-turns"

function nextPosition(position: TurnPosition, event: SessionEvent): TurnPosition {
  switch (event.kind) {
    case "request":
    case "aside":
    case "turn-started":
      return "in-turn"
    case "turn-finished":
    case "session-ended":
      return "between-turns"
    default:
      return position
  }
}
