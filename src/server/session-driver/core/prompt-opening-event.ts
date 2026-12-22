// 送った言葉が流す `request` / `aside` のイベントを組む。指した所は補足メッセージにだけ載る。
// 原寸の画像と文書の中身を記録へ紛れ込ませない口はここ1つで、本物と疑似の駆動はどちらもこれを通してからイベントを流す。

import { recordedPromptDocument } from "../../../shared/session-driver/prompt-document.ts"
import type { ReplyTarget } from "../../../shared/session/reply-target.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import { recordedPromptImages } from "./prompt-image-shelf.ts"
import type { OutgoingPrompt, PromptOpening } from "./session-driver.ts"

export function promptOpeningEvent(
  opening: PromptOpening,
  prompt: OutgoingPrompt,
  target?: ReplyTarget,
): SessionEvent {
  const recorded = {
    text: prompt.text,
    images: recordedPromptImages(prompt.images),
    documents: prompt.documents.map(recordedPromptDocument),
  }
  switch (opening) {
    case "request":
      return { kind: "request", ...recorded }
    case "resent-request":
      return { kind: "request", ...recorded, resent: true }
    case "aside":
      return target === undefined
        ? { kind: "aside", ...recorded }
        : { kind: "aside", ...recorded, target }
  }
}
