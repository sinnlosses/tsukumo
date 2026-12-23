import { describe, expect, it } from "vitest"

import { createEventDelivery } from "../../../../../src/server/session-driver/adapter/sdk/sdk-event-delivery.ts"
import { stepLimitPromptText } from "../../../../../src/server/session-driver/core/progress-nudge.ts"
import type { SessionMode } from "../../../../../src/server/session-driver/core/session-driver.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { fixedChatSummary } from "../../../../fixture/chat.ts"
import { WORK_MODE } from "../../../../fixture/sdk-tool.ts"
import { checkedTaskId } from "../../../../fixture/task-id.ts"

const CHAT_MODE: SessionMode = {
  kind: "chat",
  personaMemory: { remember: () => "written", forget: () => "erased", finishTurn: () => {} },
  chatSummary: fixedChatSummary(),
}

const TURN_STEP_LIMIT = 3

/** 部品を呼ばれた順の記録役にして、振り分けの関数を作る。 */
function recording(mode: SessionMode, step: "none" | "exceeded" = "none") {
  const calls: string[] = []
  const nudges: string[] = []
  const deliver = createEventDelivery({
    mode,
    turnStepLimit: TURN_STEP_LIMIT,
    presentScene: { observe: (event) => calls.push(`presentScene:${event.kind}`) },
    progressNudge: { observe: (event) => calls.push(`progressNudge:${event.kind}`) },
    stepWatch: {
      observe: (event) => {
        calls.push(`stepWatch:${event.kind}`)
        return step
      },
    },
    dropBrief: () => calls.push("dropBrief"),
    sendNudge: (prompt) => {
      calls.push("sendNudge")
      nudges.push(prompt)
    },
    ending: { deliver: (event) => calls.push(`ending:${event.kind}`) },
  })
  return { deliver, calls, nudges }
}

describe("createEventDelivery", () => {
  it("通常のイベントは見張りに見せてから受け手へ流す", () => {
    const { deliver, calls } = recording(WORK_MODE)

    deliver({ kind: "turn-started" })

    expect(calls).toEqual([
      "presentScene:turn-started",
      "progressNudge:turn-started",
      "stepWatch:turn-started",
      "ending:turn-started",
    ])
  })

  const unrelayed: readonly SessionEvent[] = [
    { kind: "delegate-progress", taskId: checkedTaskId("task_a"), summary: "架空の進み" },
    { kind: "progress-nudged" },
  ]

  it.each(unrelayed)("$kind は見張りが見るだけで受け手へ流さない", (event) => {
    const { deliver, calls } = recording(WORK_MODE)

    deliver(event)

    expect(calls).toEqual([
      `presentScene:${event.kind}`,
      `progressNudge:${event.kind}`,
      `stepWatch:${event.kind}`,
    ])
  })

  it("turn-finished は預かった材料を捨ててから受け手へ流す", () => {
    const { deliver, calls } = recording(CHAT_MODE)

    deliver({ kind: "turn-finished", outcome: { kind: "completed" } })

    expect(calls.slice(-2)).toEqual(["dropBrief", "ending:turn-finished"])
  })

  it("仕事の会話で歩数の上限を超えたら、その知らせを差し込む", () => {
    const { deliver, nudges } = recording(WORK_MODE, "exceeded")

    deliver({ kind: "turn-started" })

    expect(nudges).toEqual([stepLimitPromptText(TURN_STEP_LIMIT)])
  })

  it("仕事の会話でなければ歩数を数えない", () => {
    const { deliver, calls } = recording(CHAT_MODE, "exceeded")

    deliver({ kind: "turn-started" })

    expect(calls).toEqual([
      "presentScene:turn-started",
      "progressNudge:turn-started",
      "ending:turn-started",
    ])
  })
})
