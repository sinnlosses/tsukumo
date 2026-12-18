// 会話の画面の紙の頭の1行（依頼の1行目と、依頼を送った日時）。書き出した文書の表紙の帯と同じ字の形にする。

import { displayTime, firstLine } from "../../../../../shared/report/masthead-text.ts"
import type { MainViewTurn } from "../../../../../shared/session/main-view-shape.ts"
import { zonedDateTime } from "../../../../utils/clock.ts"

/** 紙の頭の1行の字。依頼の無いやり取りは `none`。`at` は `YYYY-MM-DD HH:mm` で、時刻の無い依頼は持たない。 */
export type PrintHead =
  | { readonly kind: "none" }
  | { readonly kind: "head"; readonly request: string; readonly at?: string }

export function printHeadOf(turn: Pick<MainViewTurn, "request">, timeZone: string): PrintHead {
  const { request } = turn
  if (request === undefined) {
    return { kind: "none" }
  }
  const text = firstLine(request.text)
  return request.at === undefined
    ? { kind: "head", request: text }
    : {
        kind: "head",
        request: text,
        at: displayTime(zonedDateTime(request.at, timeZone).toPlainDateTime()),
      }
}
