import { describe, expect, it } from "vitest"

import { createLoopRenewalWatch } from "../../../../../src/server/session/core/event/loop-renewal-watch.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import {
  FINISHED_LOOP_TURN,
  LOOP_REQUEST,
  scheduledWakeups,
  TURN_COMPLETED,
} from "../../../../fixture/loop-turn.ts"
import { createStubDriver } from "../../../../fixture/session-driver.ts"
import { requestEvent, sessionInfoEvent } from "../../../../fixture/session-event.ts"

const CLEARED: SessionEvent = { kind: "conversation-cleared" }
const ENDED: SessionEvent = { kind: "session-ended", reason: "架空の終了" }
const ASIDE: SessionEvent = { kind: "aside", text: "架空の補足", images: [], documents: [] }

const CLEAR_CALL = "promptWithoutRecord:/clear"
const RESEND_CALL = `prompt:resent-request:${LOOP_REQUEST}`

/** 代と同じく、畳んだあとの姿を見張りへ渡す。`calls` は見張りが起こした効果を起きた順に並べる。 */
function startWatch() {
  const stub = createStubDriver()
  const { calls } = stub
  let state: SessionState = INITIAL_SESSION_STATE
  const watch = createLoopRenewalWatch({
    driver: () => stub.driver,
    announce: (past) => {
      calls.push(`announce:${past.map(({ task }) => task.id).join(",")}`)
    },
    noteSkipped: (reason) => {
      calls.push(`skipped:${reason}`)
    },
  })
  const receive = (event: SessionEvent) => {
    state = applySessionEvent(state, event, 0)
    return watch.observe(event, state)
  }
  return {
    calls,
    receive,
    receiveAll: (...events: readonly SessionEvent[]): void => {
      events.forEach(receive)
    },
  }
}

describe("createLoopRenewalWatch", () => {
  it("1件を終えたターンのあと、/clear・一覧の知らせ・依頼文の送り直しを1回ずつ順に行う", () => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN, CLEARED, sessionInfoEvent(), TURN_COMPLETED)

    expect(calls).toEqual([CLEAR_CALL, "announce:bd-a1", RESEND_CALL])
  })

  it("見張りが送った /clear の合図にだけ renewed を返す", () => {
    const { receive, receiveAll } = startWatch()

    expect(receive(CLEARED)).toBe("received")
    receiveAll(...FINISHED_LOOP_TURN)
    expect(receive(CLEARED)).toBe("renewed")
    expect(receive(TURN_COMPLETED)).toBe("received")
  })

  it("条件が欠けたターンでは /clear を送らず、理由を1回知らせる", () => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN.slice(0, -2), scheduledWakeups(0), TURN_COMPLETED)

    expect(calls).toEqual(["skipped:no-self-wakeup"])
  })

  it("予約の無い会話のターンでは何もしない", () => {
    const { calls, receiveAll } = startWatch()

    receiveAll(sessionInfoEvent(), requestEvent(), TURN_COMPLETED)

    expect(calls).toEqual([])
  })

  it("/clear が効かずにターンが終わったら、もう一度 /clear を送らない", () => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN, TURN_COMPLETED)

    expect(calls).toEqual([CLEAR_CALL])
  })

  it.each([
    ["依頼", requestEvent("架空の別の依頼")],
    ["補足メッセージ", ASIDE],
    ["セッションの終わり", ENDED],
  ])("会話が消える前に%sが届いたら、あとで会話が消えても送り直さない", (_name, event) => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN, event, CLEARED, TURN_COMPLETED)

    expect(calls).toEqual([CLEAR_CALL])
  })

  it.each([
    ["依頼", requestEvent("架空の別の依頼")],
    ["補足メッセージ", ASIDE],
    ["セッションの終わり", ENDED],
  ])("会話が消えたあとに%sが届いたら、送り直さない", (_name, event) => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN, CLEARED, event, TURN_COMPLETED)

    expect(calls).toEqual([CLEAR_CALL, "announce:bd-a1"])
  })

  it("送り直したターンが1件を終えたら、もう一度更新する", () => {
    const { calls, receiveAll } = startWatch()

    receiveAll(...FINISHED_LOOP_TURN, CLEARED, TURN_COMPLETED)
    receiveAll(...FINISHED_LOOP_TURN, CLEARED, TURN_COMPLETED)

    expect(calls).toEqual([
      CLEAR_CALL,
      "announce:bd-a1",
      RESEND_CALL,
      CLEAR_CALL,
      "announce:bd-a1",
      RESEND_CALL,
    ])
  })
})
