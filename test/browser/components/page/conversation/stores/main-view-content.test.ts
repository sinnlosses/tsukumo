import { act } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useMainViewContent } from "../../../../../../src/browser/components/page/conversation/stores/main-view-content.ts"
import { useSessionOverview } from "../../../../../../src/browser/stores/session-overview.ts"
import { useSession } from "../../../../../../src/browser/stores/session.ts"
import type { SessionEvent } from "../../../../../../src/shared/session/session-event.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { requestEvent } from "../../../../../fixture/session-event.ts"
import { requestRecord } from "../../../../../fixture/session-record.ts"
import { checkedSessionSlot } from "../../../../../fixture/session-slot.ts"
import { putSession, putState } from "../../../../session-store.ts"

afterEach(() => {
  act(() => {
    useMainViewContent.setState(useMainViewContent.getInitialState(), true)
  })
})

function receive(...events: readonly SessionEvent[]): void {
  act(() => {
    useSession.getState().receive({
      type: "events",
      events: events.map((event) => ({ at: 0, event })),
    })
  })
}

function send(text = "架空の依頼"): void {
  receive(requestEvent(text))
}

function finish(): void {
  receive({ kind: "turn-finished", outcome: { kind: "completed" } })
}

function content(): ReturnType<typeof useMainViewContent.getState>["content"] {
  return useMainViewContent.getState().content
}

describe("useMainViewContent", () => {
  it("依頼の前は始め方の一覧、送ると働くあいだの中身、閉じるとレポートへ進む", () => {
    putSession(INITIAL_SESSION_STATE)
    expect(content().kind).toBe("welcome")

    send()
    expect(content()).toMatchObject({ kind: "work" })

    receive({ kind: "utterance", text: "架空のレポート" })
    finish()
    expect(content()).toMatchObject({ kind: "report", arrived: true })
  })

  it("閉じたあとに続きのターンが始まっても、レポートのまま", () => {
    putSession(INITIAL_SESSION_STATE)
    send()
    finish()
    receive({ kind: "turn-resumed" })
    expect(content()).toMatchObject({ kind: "report" })
  })

  it("読み込んだ時点で閉じていたやり取りは、入れ替えを経ないレポート", () => {
    putSession({ ...INITIAL_SESSION_STATE, records: [requestRecord()], nextTurnId: 1 })
    expect(content()).toMatchObject({ kind: "report", arrived: false })
  })

  it("描く件が替わると、依頼の数が同じ件でも、閉じる瞬間を見ていないレポートとして出す", () => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(1))
    putSession(INITIAL_SESSION_STATE)
    send()
    finish()
    expect(content()).toMatchObject({ kind: "report", arrived: true })

    act(() => {
      useSessionOverview.getState().showSlot(checkedSessionSlot(2))
      putState({ ...useSession.getState().state })
    })

    expect(content()).toMatchObject({ kind: "report", arrived: false })
  })

  it("閉じたら直前の姿を保ち、手放すとレポートだけが残る", () => {
    putSession(INITIAL_SESSION_STATE)
    send()
    const working = useSession.getState().state
    finish()
    expect(content()).toMatchObject({ kind: "report", before: working })

    receive({ kind: "turn-resumed" })
    expect(content()).toMatchObject({ before: working })

    act(() => {
      useMainViewContent.getState().releaseBefore()
    })
    expect(content()).toEqual({ kind: "report", exchange: 1, arrived: true })
  })

  it("直前の姿を手放す前に次の依頼を送ると、姿ごと働くあいだの中身に替わる", () => {
    putSession(INITIAL_SESSION_STATE)
    send()
    finish()
    send("架空の次の依頼")

    expect(content()).toEqual({ kind: "work", exchange: 2 })
  })

  it("/clear で記録が空になると始め方の一覧へ戻る", () => {
    putSession(INITIAL_SESSION_STATE)
    send()
    finish()
    receive({ kind: "conversation-cleared" })
    expect(content().kind).toBe("welcome")
  })
})
