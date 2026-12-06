// `report` の主役の欄に置いたタスクの依存図（`TaskGraph`）を、モデルが見るのと同じ `tools/call` で確かめる。

import { describe, expect, it } from "vitest"

import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { toSessionEvents } from "../../../../../src/server/session-driver/core/message/sdk-message.ts"
import { reportOutline } from "../../../../../src/shared/report/report-outline.ts"
import type { ReportCalledEvent } from "../../../../../src/shared/session/session-event.ts"
import { reportInput } from "../../../../fixture/a2ui-report.ts"
import { callTool } from "../../../../fixture/mcp-server.ts"
import { assistantMessage, REPORT_TOOL_FULL_NAME } from "../../../../fixture/sdk-message.ts"
import {
  CLOSING,
  REMAINING,
  SESSION_SUMMARY,
  WAITING_LINE,
  WORK_MODE,
  workServer,
} from "../../../../fixture/sdk-tool.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const GRAPH = {
  kind: "taskGraph",
  title: "架空の登録の依存",
  tasks: ["A-1", "A-2", "A-3"],
  edges: [
    ["A-1", "A-3"],
    ["A-2", "A-3"],
  ],
}

/** 本物の駆動と同じ並び（変換 → handler → 結果）で、`figure` を主役の欄に置いた `report` を 1 回呼ぶ。 */
async function callWithFigure(figure: typeof GRAPH) {
  const review = createCallReview()
  const toolUseId = "toolu_tg1"
  const input = reportInput({
    conclusion: ["架空の結論。"],
    closing: CLOSING,
    waitingLine: WAITING_LINE,
    sessionSummary: SESSION_SUMMARY,
    sessionRemaining: REMAINING,
    figure,
  })
  const converted = toSessionEvents(
    assistantMessage([{ type: "tool_use", id: toolUseId, name: REPORT_TOOL_FULL_NAME, input }]),
    ["default"],
  )
  const before = converted.flatMap((event) => review.pass(event))
  const reply = await callTool(workServer([], [], review, [], WORK_MODE), "report", input)
  const after = review.pass({
    kind: "tool-finished",
    toolUseId: checkedToolUseId(toolUseId),
    content: reply.text,
    isError: reply.isError,
  })
  return {
    reply,
    drawn: [...before, ...after].find(
      (event): event is ReportCalledEvent => event.kind === "report",
    ),
  }
}

describe("主役の欄のタスクの依存図", () => {
  it("依存の対を組で書いたタスクの依存図は通り、主役の欄に描く", async () => {
    const { reply, drawn } = await callWithFigure(GRAPH)

    expect(reply.isError).toBe(false)
    expect(reportOutline(staticOf(drawn?.components ?? [])).figure).toMatchObject([
      { component: "TaskGraph", tasks: GRAPH.tasks, edges: GRAPH.edges },
    ])
  })

  it("依存が輪になったタスクの依存図は入力の検査で差し戻す", async () => {
    const { reply, drawn } = await callWithFigure({
      ...GRAPH,
      edges: [...GRAPH.edges, ["A-3", "A-1"]],
    })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain("Input validation error")
    expect(drawn).toBeUndefined()
  })
})
