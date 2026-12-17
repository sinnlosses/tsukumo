// ブラウザへ配る写しのイベントを作る。
// ブラウザの畳み込みが読むのは `tool-finished` の失敗の先頭 `MAX_TOOL_TEXT_LENGTH` 字だけなので、
// 配る前に成功の本文を捨て、失敗の本文を切る（サーバの姿・駆動の審査へ渡す全文のイベントは変えない）。
//
// 会話の内容がイベントとして通るが、ログにもファイルにも書かない。

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { MAX_TOOL_TEXT_LENGTH } from "../../../../shared/session/session-record.ts"
import { clipText } from "../../../../shared/utils/clip-text.ts"

/** ブラウザへ配るイベントに替える。`tool-finished` 以外はそのまま返す。 */
export function deliveredEvent(event: SessionEvent): SessionEvent {
  if (event.kind !== "tool-finished") {
    return event
  }
  if (!event.isError) {
    return { ...event, content: "" }
  }
  const clipped = clipText(event.content, MAX_TOOL_TEXT_LENGTH)
  return { ...event, content: clipped.head, omittedLength: clipped.omittedLength }
}
