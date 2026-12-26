// タブの知らせを上げるか。タブの題の印と同じ入力（お伺いがあるか・最新のやり取りの結果）の変わり目と、ページが隠れているかから決める。

import type { NoticeEvent } from "../../../../../shared/contract/host.ts"
import type { TurnResult } from "../../../../../shared/session/conversation-moment.ts"

const NOTICE_EVENT_OF_RESULT = {
  working: "none",
  "no-report": "none",
  "awaiting-answer": "awaiting-answer",
  failed: "failed",
  done: "done",
  stopped: "stopped",
} as const satisfies Record<TurnResult, NoticeEvent | "none">

type ViewNoticeInput = {
  readonly pendingActive: boolean
  readonly newestResult: TurnResult
}

/**
 * `previous` から `next` へ変わった時点で上げる事象。上げないときは `none`。
 * ページが隠れていて、次の事象があり、前の事象と違い、前のやり取りが開いていた（お伺いがあるか作業中）ときだけ上げる。
 * 読み込み直後の状態と、見ているあいだに変わった回には上げない。
 */
export function viewNoticeOf(
  previous: ViewNoticeInput,
  next: ViewNoticeInput,
  hidden: boolean,
): NoticeEvent | "none" {
  const event = noticeEventOf(next)
  const wasOpen = previous.pendingActive || previous.newestResult === "working"
  return hidden && wasOpen && event !== noticeEventOf(previous) ? event : "none"
}

/** お伺いがあるときは結果より先に答え待ち（`roomStatusOf` と同じ順）。 */
function noticeEventOf(input: ViewNoticeInput): NoticeEvent | "none" {
  return input.pendingActive ? "awaiting-answer" : NOTICE_EVENT_OF_RESULT[input.newestResult]
}
