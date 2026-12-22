import { describe, expect, it } from "vitest"

import { asidePromptText } from "../../../../../src/server/session-driver/core/aside-prompt.ts"
import { progressNudgeSendText } from "../../../../../src/server/session-driver/core/progress-nudge.ts"
import { inputLedgerOf } from "../../../../../src/server/session-driver/core/session/input-ledger.ts"
import { assistantMessage, userMessage } from "../../../../fixture/sdk-message.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { eventsOf } from "../../../../fixture/session-restore.ts"

const FIRST = "00000000-0000-4000-8000-000000000001"
const SECOND = "00000000-0000-4000-8000-000000000002"
const THIRD = "00000000-0000-4000-8000-000000000003"
const REPLY = "00000000-0000-4000-8000-000000000004"

/** tsukumo が送った入力の行（`origin` が human で、送ったときの uuid を持つ）。 */
function sent(text: string, uuid: string): unknown {
  return Object.assign({}, userMessage(text), { uuid, origin: { kind: "human" } })
}

function reply(text: string, uuid: string): unknown {
  return Object.assign({}, assistantMessage([{ type: "text", text }]), { uuid })
}

/** 走っているターンが取り込んだ入力の行（`getSessionMessages` は transcript の `queued_command` の行を、送った uuid と `isQueuedCommand` を持つ `user` の行にして返す）。 */
function queued(text: string, uuid: string): unknown {
  return Object.assign({}, sent(text, uuid), { isQueuedCommand: true })
}

describe("toRestoredEvents（入力の記録のあるセッション）", () => {
  it("記録で依頼と分かる入力は、補足メッセージや差し込みの包みで始まっても依頼のまま残る", () => {
    const aside = asidePromptText("架空の依頼A")
    const progress = progressNudgeSendText({ kind: "nudge", summary: "架空の依頼B" }, "")
    const ledger = inputLedgerOf([
      { kind: "input", uuid: FIRST, input: "request" },
      { kind: "input", uuid: SECOND, input: "request" },
    ])

    expect(eventsOf([sent(aside, FIRST), sent(progress, SECOND)], ledger)).toEqual([
      requestEvent(aside),
      { kind: "turn-finished", outcome: { kind: "completed" } },
      requestEvent(progress),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("記録で補足メッセージ・差し込みと分かる入力は、包みを外した補足メッセージ・続きのターンにする", () => {
    const ledger = inputLedgerOf([
      { kind: "input", uuid: FIRST, input: "request" },
      { kind: "input", uuid: SECOND, input: "aside" },
      { kind: "input", uuid: THIRD, input: "progress-nudge" },
    ])

    expect(
      eventsOf(
        [
          sent("架空の依頼", FIRST),
          sent(asidePromptText("架空の問い"), SECOND),
          sent(progressNudgeSendText({ kind: "nudge", summary: "架空の進み" }, ""), THIRD),
        ],
        ledger,
      ).map((event) => event.kind),
    ).toEqual([
      "request",
      "turn-finished",
      "aside",
      "turn-finished",
      "turn-resumed",
      "turn-finished",
    ])
  })

  it("記録で送り直しと分かる依頼には、送り直しの印が付く", () => {
    const ledger = inputLedgerOf([{ kind: "input", uuid: FIRST, input: "resent-request" }])

    expect(eventsOf([sent("架空の依頼", FIRST)], ledger)).toEqual([
      { ...requestEvent("架空の依頼"), resent: true },
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("uuid の無いメッセージは、空の鍵で記録を引かず包みで見分ける", () => {
    const aside = asidePromptText("架空の問い")
    const ledger = inputLedgerOf([{ kind: "input", uuid: "", input: "request" }])

    expect(eventsOf([userMessage(aside)], ledger).map((event) => event.kind)).toEqual([
      "aside",
      "turn-finished",
    ])
  })

  it("記録に無い uuid の入力は、包みで見分ける", () => {
    const ledger = inputLedgerOf([{ kind: "input", uuid: FIRST, input: "request" }])

    expect(
      eventsOf([sent("架空の依頼", FIRST), sent(asidePromptText("架空の問い"), SECOND)], ledger)[2],
    ).toEqual({ kind: "aside", text: "架空の問い", images: [], documents: [] })
  })

  it("指した所つきの補足メッセージは、字を包みから・鍵を記録から読んで戻る（部品だけ・節つき・行つき）", () => {
    const key = { reportToolUseId: "toolu_fictional", componentId: "c1" }
    const rowKey = { ...key, rowIndex: 3 }
    const cases = [
      {
        label: { component: "架空の表" },
        key,
      },
      {
        label: { section: "架空の節", component: "架空の表" },
        key,
      },
      {
        label: { component: "架空の表", row: "架空の行" },
        key: rowKey,
      },
      {
        label: { section: "架空の節", component: "架空の表", row: "架空の行" },
        key: rowKey,
      },
    ]
    for (const target of cases) {
      const ledger = inputLedgerOf([
        { kind: "input", uuid: FIRST, input: "aside", target: target.key },
      ])
      expect(
        eventsOf([sent(asidePromptText("架空の問い", target.label), FIRST)], ledger)[0],
      ).toEqual({ kind: "aside", text: "架空の問い", images: [], documents: [], target })
    }
  })

  it("target の無い古い記録の補足メッセージは、指した所の行があっても target を戻さない", () => {
    const ledger = inputLedgerOf([{ kind: "input", uuid: FIRST, input: "aside" }])

    expect(
      eventsOf([sent(asidePromptText("架空の問い", { component: "架空の表" }), FIRST)], ledger)[0],
    ).toEqual({ kind: "aside", text: "架空の問い", images: [], documents: [] })
  })

  it("記録にあるターンの終わり方（中断・失敗）で閉じ、引けないターンは完了で閉じる", () => {
    const ledger = inputLedgerOf([
      { kind: "input", uuid: FIRST, input: "request" },
      { kind: "turn-end", uuids: [FIRST], outcome: { kind: "interrupted" } },
      {
        kind: "turn-end",
        uuids: [REPLY],
        outcome: { kind: "failed", cause: { kind: "max-turns" } },
      },
    ])
    const notification = Object.assign({}, userMessage("架空の知らせ"), {
      uuid: THIRD,
      origin: { kind: "task-notification" },
    })

    expect(
      eventsOf(
        [
          sent("架空の依頼", FIRST),
          notification,
          reply("架空の続き", REPLY),
          sent("架空の次の依頼", SECOND),
        ],
        ledger,
      ),
    ).toEqual([
      requestEvent(),
      { kind: "turn-finished", outcome: { kind: "interrupted" } },
      { kind: "turn-resumed" },
      { kind: "utterance", text: "架空の続き" },
      { kind: "turn-finished", outcome: { kind: "failed", cause: { kind: "max-turns" } } },
      requestEvent("架空の次の依頼"),
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])
  })

  it("記録で同じターンが受け取ったと分かる補足メッセージの手前では、ターンを閉じない", () => {
    const ledger = inputLedgerOf([
      { kind: "input", uuid: FIRST, input: "request" },
      { kind: "input", uuid: SECOND, input: "aside" },
      { kind: "turn-end", uuids: [FIRST, SECOND, REPLY], outcome: { kind: "completed" } },
    ])

    expect(
      eventsOf(
        [
          sent("架空の依頼", FIRST),
          sent(asidePromptText("架空の問い"), SECOND),
          reply("架空の答え", REPLY),
        ],
        ledger,
      ),
    ).toEqual([
      requestEvent("架空の依頼"),
      { kind: "aside", text: "架空の問い", images: [], documents: [] },
      { kind: "utterance", text: "架空の答え" },
      { kind: "turn-finished", outcome: { kind: "completed" }, asideConsumed: true },
    ])
  })

  describe("走っているターンが取り込んだ入力の行", () => {
    const EXPECTED_TURN = [
      requestEvent("架空の依頼"),
      { kind: "aside", text: "架空の問い", images: [], documents: [] },
      { kind: "utterance", text: "架空の答え" },
      { kind: "turn-finished", outcome: { kind: "completed" }, asideConsumed: true },
    ]

    it("補足メッセージを起こし、記録にターンが無くても手前でターンを閉じず、ターンの終わりに取り込んだ印を立てる", () => {
      const ledger = inputLedgerOf([
        { kind: "input", uuid: FIRST, input: "request" },
        { kind: "input", uuid: SECOND, input: "aside" },
      ])

      expect(
        eventsOf(
          [
            sent("架空の依頼", FIRST),
            queued(asidePromptText("架空の問い"), SECOND),
            reply("架空の答え", REPLY),
          ],
          ledger,
        ),
      ).toEqual(EXPECTED_TURN)
    })

    it("記録が無くても、包みで補足メッセージと見分けて手前でターンを閉じない", () => {
      expect(
        eventsOf([
          sent("架空の依頼", FIRST),
          queued(asidePromptText("架空の問い"), SECOND),
          reply("架空の答え", REPLY),
        ]),
      ).toEqual(EXPECTED_TURN)
    })

    it("進みの差し込みの行からは出来事を起こさない", () => {
      const ledger = inputLedgerOf([
        { kind: "input", uuid: FIRST, input: "request" },
        { kind: "input", uuid: SECOND, input: "progress-nudge" },
      ])

      expect(
        eventsOf(
          [
            sent("架空の依頼", FIRST),
            queued(progressNudgeSendText({ kind: "nudge", summary: "架空の進み" }, ""), SECOND),
            reply("架空の答え", REPLY),
          ],
          ledger,
        ),
      ).toEqual([
        requestEvent("架空の依頼"),
        { kind: "utterance", text: "架空の答え" },
        { kind: "turn-finished", outcome: { kind: "completed" } },
      ])
    })
  })
})
