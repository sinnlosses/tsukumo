// `report` の `keyFigureConditions`（数のカードの計測条件）。形と構造の検査・イベントの根への載り方・差し戻しのあとの引き継ぎを、モデルが見るのと同じ口で確かめる。

import { describe, expect, it } from "vitest"

import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { toSessionEvents } from "../../../../../src/server/session-driver/core/message/sdk-message.ts"
import type { ReportCalledEvent } from "../../../../../src/shared/session/session-event.ts"
import { callReport, reportInput } from "../../../../fixture/a2ui-report.ts"
import { callTool } from "../../../../fixture/mcp-server.ts"
import { assistantMessage, REPORT_TOOL_FULL_NAME } from "../../../../fixture/sdk-message.ts"
import {
  CLOSING,
  FIGURE,
  REMAINING,
  SESSION_SUMMARY,
  WAITING_LINE,
  workServer,
} from "../../../../fixture/sdk-tool.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const COMPLETE = {
  conclusion: ["架空の結論"],
  figure: FIGURE,
  closing: CLOSING,
  sessionSummary: SESSION_SUMMARY,
  sessionRemaining: REMAINING,
  waitingLine: WAITING_LINE,
}

const KEY_FIGURES = [
  { value: "1.2秒", label: "架空の中央値" },
  { value: "1.9秒", label: "架空の最大" },
  { value: "2回", label: "架空の超えた回" },
]

const CONDITIONS = {
  runs: 10,
  subject: "架空の起動",
  method: "`node 架空.ts --runs 10`",
  at: "12月5日 21:40",
}

const CONDITIONS_PATH = '"path":"/components/0/keyFigureConditions"'

describe("report の keyFigureConditions の形", () => {
  it("回数・対象・手段がそろえば受け付け、時刻は省ける", async () => {
    const { at: _at, ...withoutAt } = CONDITIONS
    const replies = await Promise.all(
      [CONDITIONS, withoutAt].map((keyFigureConditions) =>
        callReport(workServer(), { ...COMPLETE, keyFigures: KEY_FIGURES, keyFigureConditions }),
      ),
    )

    expect(replies.map((reply) => reply.isError)).toEqual([false, false])
  })

  it.each([
    { name: "回数が無い", keyFigureConditions: { subject: "架空の起動", method: "架空の手段" } },
    { name: "対象が無い", keyFigureConditions: { runs: 10, method: "架空の手段" } },
    { name: "手段が無い", keyFigureConditions: { runs: 10, subject: "架空の起動" } },
    { name: "回数が 0", keyFigureConditions: { ...CONDITIONS, runs: 0 } },
    { name: "回数が整数でない", keyFigureConditions: { ...CONDITIONS, runs: 2.5 } },
    { name: "対象が空白だけ", keyFigureConditions: { ...CONDITIONS, subject: "  " } },
  ])("$name形は落とす", async ({ keyFigureConditions }) => {
    const reply = await callReport(workServer(), {
      ...COMPLETE,
      keyFigures: KEY_FIGURES,
      keyFigureConditions,
    })

    expect(reply.isError).toBe(true)
  })
})

describe("report の keyFigureConditions と keyFigures", () => {
  it("keyFigures の無い呼び出しは構造の検査で差し戻し、条件の欄を path で指す", async () => {
    const reply = await callReport(workServer(), { ...COMPLETE, keyFigureConditions: CONDITIONS })

    expect(reply.isError).toBe(true)
    expect(reply.text).toContain('"code":"VALIDATION_FAILED"')
    expect(reply.text).toContain(CONDITIONS_PATH)
  })

  it("差し戻しのあと keyFigures を省いて条件だけ渡した出し直しは、引き継いだ keyFigures で通る", async () => {
    const review = createCallReview()

    // conclusion が3要素以上だと差し戻される
    const first = await reportCall(review, "toolu_c1", {
      ...COMPLETE,
      conclusion: ["架空の一文目。", "架空の二文目。", "架空の三文目。"],
      keyFigures: KEY_FIGURES,
    })
    const resent = await reportCall(review, "toolu_c2", {
      conclusion: ["架空の直した結論"],
      keyFigureConditions: CONDITIONS,
    })

    expect(first.reply.isError).toBe(true)
    expect(resent.reply.isError).toBe(false)
    expect(resent.reply.text).not.toContain(CONDITIONS_PATH)
  })
})

describe("report の keyFigureConditions のイベントと引き継ぎ", () => {
  it("渡した条件は report のイベントの根の Report に載る", async () => {
    const { reply, event } = await reportCall(createCallReview(), "toolu_c1", {
      ...COMPLETE,
      keyFigures: KEY_FIGURES,
      keyFigureConditions: CONDITIONS,
    })

    expect(reply.isError).toBe(false)
    expect(rootOf(event)).toMatchObject({ keyFigureConditions: CONDITIONS })
  })

  it("差し戻しのあと省いて出し直すと、直前に差し戻した呼び出しの条件を引き継ぐ", async () => {
    const review = createCallReview()

    // conclusion が3要素以上だと差し戻される
    await reportCall(review, "toolu_c1", {
      ...COMPLETE,
      conclusion: ["架空の一文目。", "架空の二文目。", "架空の三文目。"],
      keyFigures: KEY_FIGURES,
      keyFigureConditions: CONDITIONS,
    })
    const resent = await reportCall(review, "toolu_c2", { conclusion: ["架空の直した結論"] })

    expect(resent.reply.isError).toBe(false)
    expect(rootOf(resent.event)).toMatchObject({ keyFigureConditions: CONDITIONS })
    expect(resent.event?.inheritedFields).toContain("keyFigureConditions")
  })
})

function rootOf(event?: ReportCalledEvent) {
  return event?.components.find((part) => part.id === "root")
}

/** モデルの呼び出し1回。変換したイベントと tool の結果を、動いているときと同じ順で `review` に流す。 */
async function reportCall(
  review: ReturnType<typeof createCallReview>,
  id: string,
  fields: Readonly<Record<string, unknown>>,
) {
  const input = reportInput(fields)
  const converted = toSessionEvents(
    assistantMessage([{ type: "tool_use", id, name: REPORT_TOOL_FULL_NAME, input }]),
    ["default"],
  )
  const before = converted.flatMap((event) => review.pass(event))
  const reply = await callTool(workServer([], [], review), "report", input)
  const after = review.pass({
    kind: "tool-finished",
    toolUseId: checkedToolUseId(id),
    content: reply.text,
    isError: reply.isError,
  })
  const event = [...before, ...after].find(
    (candidate): candidate is ReportCalledEvent => candidate.kind === "report",
  )
  return { reply, event }
}
