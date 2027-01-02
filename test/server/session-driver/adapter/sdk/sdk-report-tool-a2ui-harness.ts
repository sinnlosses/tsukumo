// a2ui の report を呼ぶテストが共有する、正しい一覧の素材と、`report` を呼んでいく口。

import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import {
  type CallReview,
  createCallReview,
} from "../../../../../src/server/session-driver/core/call-review.ts"
import { toSessionEvents } from "../../../../../src/server/session-driver/core/message/sdk-message.ts"
import type { ReportCalledEvent } from "../../../../../src/shared/session/session-event.ts"
import { callTool } from "../../../../fixture/mcp-server.ts"
import { assistantMessage, REPORT_TOOL_FULL_NAME } from "../../../../fixture/sdk-message.ts"
import {
  CLOSING,
  REMAINING,
  SESSION_SUMMARY,
  TURN_TITLE,
  WAITING_LINE,
  WORK_MODE,
  workServer,
} from "../../../../fixture/sdk-tool.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

export const ROOT = {
  id: "root",
  component: "Report",
  conclusion: ["架空の結論。"],
  figureNone: "short-answer",
  closing: CLOSING,
  waitingLine: WAITING_LINE,
  sessionSummary: SESSION_SUMMARY,
  sessionRemaining: REMAINING,
  turnTitle: TURN_TITLE,
  children: ["sec"],
}

export const paragraph = (id: string, text: string) => ({ id, component: "Paragraph", text })

/** 推奨の印つきの 2 案と、観点 1 行の選択肢の比較。`values` は観点の値の並び。 */
export const optionCompare = (id: string, values: readonly string[]) => ({
  id,
  component: "OptionCompare",
  title: "架空の保存先の2案",
  options: [
    { name: "架空の案A", summary: "架空の要旨", verdict: "recommend" },
    { name: "架空の案B", summary: "架空の要旨" },
  ],
  criteria: [{ name: "架空の観点", values }],
})

/** 正しい一覧。節 1 つに地の文 1 つ。 */
export const VALID = [
  ROOT,
  { id: "sec", component: "Section", heading: "架空のセクション", children: ["p"] },
  paragraph("p", "架空の本文。"),
]

/** 本物の駆動と同じ並び（変換 → handler → 結果）で `report` を 1 回呼び、tool の返事と `review` が流したイベントを返す。 */
export async function reviewedReportCall(
  review: CallReview,
  titles: string[],
  toolUseId: string,
  input: Readonly<Record<string, unknown>>,
) {
  const converted = toSessionEvents(
    assistantMessage([{ type: "tool_use", id: toolUseId, name: REPORT_TOOL_FULL_NAME, input }]),
    ["default"],
  )
  const before = converted.flatMap((event) => review.pass(event))
  const reply = await callTool(workServer([], titles, review, [], WORK_MODE), "report", input)
  const after = review.pass({
    kind: "tool-finished",
    toolUseId: checkedToolUseId(toolUseId),
    content: reply.text,
    isError: reply.isError,
  })
  return { reply, events: [...before, ...after] }
}

/** {@link reviewedReportCall} を 1 つのセッションに続けて呼んでいく口。 */
export function session() {
  const inner = createCallReview()
  const drafts: ReportDraft[] = []
  const review: CallReview = {
    ...inner,
    judgeReport: (draft) => {
      drafts.push(draft)
      return inner.judgeReport(draft)
    },
  }
  let count = 0
  return {
    drafts,
    call: async (components: readonly unknown[]) => {
      count += 1
      const toolUseId = `toolu_a${String(count)}`
      const { reply, events } = await reviewedReportCall(review, [], toolUseId, { components })
      return {
        reply,
        drawn: events.find((event): event is ReportCalledEvent => event.kind === "report"),
        rejected: events.find((event) => event.kind === "report-rejected"),
        counted: events.find((event) => event.kind === "report-counted"),
      }
    },
  }
}
