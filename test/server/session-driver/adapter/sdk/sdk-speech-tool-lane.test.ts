// レーンの委譲先の `speak` を、`PreToolUse` フックから handler まで通して確かめる。

import { describe, expect, it } from "vitest"

import {
  type CallReview,
  createCallReview,
} from "../../../../../src/server/session-driver/core/call-review.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { LANE_PLAN, laneOf } from "../../../../fixture/lane.ts"
import { callTool } from "../../../../fixture/mcp-server.ts"
import { workServer } from "../../../../fixture/sdk-tool.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { runPreToolUse } from "../../../../fixture/tool-use-hook-table.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const LANE = laneOf("T-a", "wf-a")
const PLAIN = laneOf("T-b", "wf-plain")

const SPEECH = { text: "架空のレーンの声", expression: "default" }
const REJECTED_WORDING = { text: "架空のセリフで再演する", expression: "default" }

/** `runPreToolUse` が入力に付ける呼び出しの ID。 */
const HOOKED_CALL = "t-1"

const speakCalled = (toolUseId: string): SessionEvent => ({
  kind: "speak-called",
  toolUseId: checkedToolUseId(toolUseId),
  speech: { kind: "speech", text: "架空のメインのセリフ", expression: "default" },
})

const speakFinished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の差し戻し" : "ok",
  isError,
})

/** レーンの実行（agent-lane）とレーンでない実行（agent-plain）が走り、依頼が届いたままの `CallReview`。 */
const laneReview = (): CallReview => {
  const review = createCallReview()
  review.pass(requestEvent())
  review.holdLaunch(checkedToolUseId("toolu_launch"), { taskId: LANE.taskId, plan: LANE_PLAN })
  for (const [run, agentId, toolUseId] of [
    [LANE.run, "agent-lane", "toolu_launch"],
    [PLAIN.run, "agent-plain", "toolu_plain_launch"],
  ] as const) {
    review.pass({
      kind: "workflow-started",
      taskId: run,
      toolUseId: checkedToolUseId(toolUseId),
    })
    review.pass({
      kind: "workflow-progress",
      progress: {
        taskId: run,
        phases: [],
        agents: [{ index: 0, agentId, state: "start", phaseTitle: "impl-1" }],
      },
    })
  }
  return review
}

/** 依頼のあとにメインがセリフを1つ描き、新しい事実の届いていない {@link laneReview}。 */
const spokenLaneReview = (): CallReview => {
  const review = laneReview()
  review.pass(speakCalled("toolu_main"))
  review.pass(speakFinished("toolu_main", false))
  return review
}

/** フックを通した `speak` を handler へ渡し、応答と流れたイベントを返す。`agentId` が無ければメインの呼び出し。 */
const speakAs = async (
  review: CallReview,
  agentId: string | undefined,
  args: Readonly<Record<string, unknown>>,
) => {
  const events: SessionEvent[] = []
  expect(
    await runPreToolUse("mcp__tsukumo__speak", args, agentId, {
      holdLaneCall: review.holdLaneCall,
    }),
  ).toEqual({})
  return { reply: await handled(review, args, events), events }
}

const handled = (review: CallReview, args: object, events: SessionEvent[]) =>
  callTool(workServer(events, [], review), "speak", args, {
    "claudecode/toolUseId": HOOKED_CALL,
  })

const NOTHING_NEW = {
  text: expect.stringContaining("このセリフは画面に出していない"),
  isError: true,
  endsTurn: false,
}

describe("レーンの委譲先の speak", () => {
  it("新しい事実が無くても通り、レーンの出どころを付けた lane-speech を1件だけ流す", async () => {
    const { reply, events } = await speakAs(spokenLaneReview(), "agent-lane", SPEECH)

    expect(reply).toEqual({ text: "ok", isError: false, endsTurn: false })
    expect(events).toEqual([{ kind: "lane-speech", lane: LANE, ...SPEECH }])
  })

  it("委譲先の範囲の外の phase でも差し戻さない", async () => {
    const review = laneReview()
    review.judgeWorkPlan({
      phases: ["架空の計画", "架空の実装"],
      current: 0,
      delegatedRange: { first: 1, count: 1 },
    })

    const { reply } = await speakAs(review, "agent-lane", { ...SPEECH, phase: 9 })

    expect(reply.isError).toBe(false)
  })

  it("メインの新しい事実を使い切らず、続くメインの speak が通る", async () => {
    const review = laneReview()

    await speakAs(review, "agent-lane", SPEECH)

    expect(review.judgeSpeech({ text: "架空のメインのセリフ" })).toEqual({ kind: "accepted" })
  })

  it("語彙の違反は差し戻し、イベントを流さず、続くメインの差し戻しの記録に混ざらない", async () => {
    const review = laneReview()
    review.pass(speakCalled("toolu_main"))

    const { reply, events } = await speakAs(review, "agent-lane", REJECTED_WORDING)

    expect(reply).toEqual({
      text: expect.stringContaining("再演"),
      isError: true,
      endsTurn: false,
    })
    expect(events).toEqual([])
    expect(review.pass(speakFinished("toolu_main", true))).toEqual([
      speakFinished("toolu_main", true),
    ])
  })

  it("預けた呼び出しは1回で忘れ、同じ ID の2回目はメインの判定に戻る", async () => {
    const review = spokenLaneReview()
    await speakAs(review, "agent-lane", SPEECH)
    const events: SessionEvent[] = []

    expect(await handled(review, SPEECH, events)).toEqual(NOTHING_NEW)
    expect(events).toEqual([])
  })

  it.each([
    { caller: "レーンでない実行の agent", agentId: "agent-plain" },
    { caller: "写しに無い agent", agentId: "agent-unknown" },
    { caller: "メイン", agentId: undefined },
  ])("$caller の speak は、メインの判定に掛かり、lane-speech を流さない", async ({ agentId }) => {
    const rejected = await speakAs(spokenLaneReview(), agentId, SPEECH)
    const accepted = await speakAs(laneReview(), agentId, SPEECH)

    expect(rejected.reply).toEqual(NOTHING_NEW)
    expect(accepted.reply.isError).toBe(false)
    expect([...rejected.events, ...accepted.events]).toEqual([])
  })
})
