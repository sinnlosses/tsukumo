import { describe, expect, it } from "vitest"

import {
  type CallReview,
  createCallReview,
} from "../../../../../src/server/session-driver/core/call-review.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { callReport } from "../../../../fixture/a2ui-report.ts"
import { callTool } from "../../../../fixture/mcp-server.ts"
import {
  CHAT_MODE,
  CLOSING,
  FIGURE,
  REMAINING,
  SESSION_SUMMARY,
  toolServer,
  WAITING_LINE,
  workServer,
} from "../../../../fixture/sdk-tool.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

describe("speak の差し戻し", () => {
  it("仕事のときは、描いたセリフのあとに新しい事実の無い speak を差し戻しの一文で返す", async () => {
    const reply = await callTool(workServer([], [], spokenReview()), "speak", CLOSING)

    expect(reply).toEqual({
      text: expect.stringContaining("このセリフは画面に出していない"),
      isError: true,
      endsTurn: false,
    })
  })

  it("雑談のときは差し戻さない", async () => {
    const reply = await callTool(chatServer(spokenReview()), "speak", CLOSING)

    expect(reply).toEqual({ text: "ok", isError: false, endsTurn: false })
  })

  it("雑談のときは語彙を判定せず、あとで isError で返った speak にも語彙の差し戻しの記録を出さない", async () => {
    const review = createCallReview()

    const reply = await callTool(chatServer(review), "speak", {
      text: "架空のセリフで再演する",
      expression: "default",
    })
    review.pass(speakCalled("toolu_speak_2"))

    expect(reply).toEqual({ text: "ok", isError: false, endsTurn: false })
    expect(review.pass(speakFinished("toolu_speak_2", true))).toEqual([
      speakFinished("toolu_speak_2", true),
    ])
  })
})

function chatServer(review: CallReview) {
  return toolServer({ mode: CHAT_MODE, callReview: review })
}

const speakCalled = (toolUseId: string): SessionEvent => ({
  kind: "speak-called",
  toolUseId: checkedToolUseId(toolUseId),
  speech: { kind: "speech", text: "架空のセリフ", expression: "default" },
})

const speakFinished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の差し戻し" : "ok",
  isError,
})

/** セリフを1つ描いたあと、新しい事実の届いていない `CallReview`。 */
function spokenReview(): CallReview {
  const review = createCallReview()
  review.pass(speakCalled("toolu_speak_1"))
  review.pass(speakFinished("toolu_speak_1", false))
  return review
}

function rangedReview(): CallReview {
  const review = createCallReview()
  review.pass(requestEvent())
  review.judgeWorkPlan({
    phases: ["架空の計画", "架空の実装A", "架空の実装B", "架空のレビュー"],
    current: 0,
    delegatedRange: { first: 1, count: 2 },
  })
  return review
}

describe("speak の phase の差し戻し", () => {
  const rejected = {
    text: expect.stringContaining("`phase` が委譲先の範囲の外を指している"),
    isError: true,
    endsTurn: false,
  }

  it("範囲があるあいだ、範囲の外の phase の speak を差し戻し、範囲の中の phase は通す", async () => {
    expect(
      await callTool(workServer([], [], rangedReview()), "speak", {
        text: "架空のセリフ",
        expression: "default",
        phase: 3,
      }),
    ).toEqual(rejected)
    expect(
      await callTool(workServer([], [], rangedReview()), "speak", {
        text: "架空のセリフ",
        expression: "default",
        phase: 2,
      }),
    ).toMatchObject({ isError: false })
  })

  it("本文のフェーズの番号は読まず、phase を省いた speak と report は範囲の外の番号を書いても通る", async () => {
    expect(
      await callTool(workServer([], [], rangedReview()), "speak", {
        text: "フェーズ9が返った。階段3も見た",
        expression: "default",
      }),
    ).toMatchObject({ isError: false })
    expect(
      await callReport(workServer([], [], rangedReview()), {
        conclusion: ["フェーズ9まで済んだ"],
        workPlanClosing: "stopped",
        closing: { text: "フェーズ9まで済んだ", expression: "default" },
        figure: FIGURE,
        sessionSummary: SESSION_SUMMARY,
        sessionRemaining: REMAINING,
        waitingLine: WAITING_LINE,
      }),
    ).toMatchObject({ isError: false, endsTurn: true })
  })

  it("範囲が無ければ phase を検査しない", async () => {
    expect(
      await callTool(workServer(), "speak", {
        text: "架空のセリフ",
        expression: "default",
        phase: 9,
      }),
    ).toMatchObject({ isError: false })
  })
})
