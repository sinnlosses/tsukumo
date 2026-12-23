import { describe, expect, it } from "vitest"

import { createReportDraftIntake } from "../../../../../src/server/report/core/body/draft-component-intake.ts"
import { createReportGate } from "../../../../../src/server/report/core/prompt/report-tool.ts"
import { relayMessages } from "../../../../../src/server/session-driver/adapter/sdk/sdk-message-relay.ts"
import { createSessionTitleWriter } from "../../../../../src/server/session-driver/adapter/sdk/sdk-session.ts"
import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { createInterruptMark } from "../../../../../src/server/session-driver/core/interrupt-mark.ts"
import { createPromptDelayWatch } from "../../../../../src/server/session-driver/core/prompt-delay.ts"
import { createInputLedgerIntake } from "../../../../../src/server/session-driver/core/session/input-ledger.ts"
import { createSessionTitleIntake } from "../../../../../src/server/session-driver/core/session/session-title.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { sessionDriverOptions } from "../../../../fixture/session-driver-option.ts"

/** 合成した反復を流し切り、出口に届いたイベントを返す。 */
async function relayed(session: AsyncIterable<unknown>): Promise<readonly SessionEvent[]> {
  const events: SessionEvent[] = []
  const callReview = createCallReview(() => [])
  await relayMessages({
    session,
    options: sessionDriverOptions({
      onEvent: (event) => {
        events.push(event)
      },
    }),
    reportGate: createReportGate(callReview.nothingNewRejected, callReview.backgroundRunning),
    callReview,
    titleIntake: createSessionTitleIntake(),
    titleWriter: createSessionTitleWriter(),
    delayWatch: createPromptDelayWatch(() => {}),
    interruptMark: createInterruptMark(),
    ledgerIntake: createInputLedgerIntake(),
    draftIntake: createReportDraftIntake(),
    denials: { finishTurn: () => {} },
  })
  return events
}

/** `messages` を順に流し、`failure` があればそれを投げて落ちる反復。 */
async function* replay(
  messages: readonly unknown[],
  failure?: { readonly thrown: unknown },
): AsyncGenerator<unknown> {
  yield* messages
  if (failure !== undefined) {
    throw failure.thrown
  }
}

describe("relayMessages の終わり方", () => {
  it("反復が終わったら session-ended を流す", async () => {
    expect(await relayed(replay([]))).toEqual([
      { kind: "session-ended", reason: "セッションが終了した" },
    ])
  })

  it("反復が例外で落ちたら、例外の message を理由にする", async () => {
    expect(await relayed(replay([], { thrown: new Error("架空の失敗") }))).toEqual([
      { kind: "session-ended", reason: "架空の失敗" },
    ])
  })

  it("Error でない例外は原因不明にする", async () => {
    expect(await relayed(replay([], { thrown: "架空の文字列" }))).toEqual([
      { kind: "session-ended", reason: "原因不明" },
    ])
  })

  it("届いた順にイベントを流してから session-ended を流す", async () => {
    const messages = [
      { type: "system", subtype: "compact_boundary" },
      { type: "conversation_reset" },
    ]

    expect((await relayed(replay(messages))).map((event) => event.kind)).toEqual([
      "compact-boundary",
      "conversation-cleared",
      "session-ended",
    ])
  })
})
