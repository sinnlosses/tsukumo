// 読んでいる場所を引く印の値。やり取りが完了して行が「作業の経過」へ移っても、書きかけが確定版に替わっても、同じ値になるもので作る。

import type { MainViewStep } from "../../../../../../domain/main-view/main-view-shape.ts"
import type { ProgressItem, StreamItem } from "./stream-item-list.ts"

/** レポートの器の印。値は `toolUseId`。 */
export const READING_REPORT_ATTRIBUTE = "data-reading-report"

/** 流れの行の印。 */
export const READING_ROW_ATTRIBUTE = "data-reading-row"

export type ReadingMarkAttributes = Readonly<Record<`data-${string}`, string>>

/** 行を包む要素に付ける値。包まない行（本文は自分の器に付ける）と、完了の前後で対応しない行は `undefined`。 */
export function rowMarkOf(turnId: number, item: StreamItem | ProgressItem): string | undefined {
  switch (item.kind) {
    case "post":
      return item.origin === "request"
        ? requestMarkOf(turnId)
        : markIn(turnId, `aside:${String(item.position)}`)
    case "say":
      return markIn(turnId, `say:${String(item.speechIndex)}`)
    case "question":
    case "answer":
      return markIn(turnId, `${item.kind}:${item.entry.toolUseId}`)
    case "body":
    case "fold":
    case "plan":
    case "failure":
      return undefined
  }
}

/** 依頼の印。畳んだカードと依頼の吹き出しが同じ値を持つ。 */
export function requestMarkOf(turnId: number): string {
  return markIn(turnId, "request")
}

export function reportMarkOf(toolUseId: string): ReadingMarkAttributes {
  return { [READING_REPORT_ATTRIBUTE]: toolUseId }
}

/** 本文のステップの器に付ける印。 */
export function stepMarkOf(turnId: number, step: MainViewStep): ReadingMarkAttributes {
  switch (step.origin.kind) {
    case "tool-report":
      return reportMarkOf(step.origin.toolUseId)
    case "detail":
    case "phase-summary":
      return { [READING_ROW_ATTRIBUTE]: markIn(turnId, `body:${String(step.origin.position)}`) }
    case "partial-utterance":
    case "none":
      return {}
  }
}

/** 行の位置はやり取りの中の添字なので、番号を付けないと並んだやり取りの間で値が重なる。 */
function markIn(turnId: number, mark: string): string {
  return `${String(turnId)}/${mark}`
}
