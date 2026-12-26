import { describe, expect, it } from "vitest"

import {
  createWelcomeKeeper,
  type SlotWelcomeKeeper,
  type WelcomeWritingEvent,
} from "../../../../src/server/welcome-greeting/core/kept-welcome.ts"
import {
  START_VISIT,
  type WelcomeVisit,
} from "../../../../src/server/welcome-greeting/core/welcome-greeting.ts"
import type { WrittenReactions } from "../../../../src/shared/recommendation/reaction.ts"
import type { WelcomeGreeting } from "../../../../src/shared/recommendation/welcome-greeting.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import type { SessionId } from "../../../../src/shared/session/session-id.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"

// すべて手で書いた架空の挨拶と反応の行。

const S1 = checkedSessionId("s1")
const S2 = checkedSessionId("s2")

const RESUME_VISIT = { kind: "resume", away: "数時間" } as const satisfies WelcomeVisit

const GREETING = {
  withCard: "架空の挨拶、{札} から",
  withoutCard: "架空の挨拶",
  withRemaining: "架空のおかえり、{残り} から",
  expression: "default",
} as const satisfies WelcomeGreeting

const REWRITTEN = {
  withCard: "架空の書き直し、{札} から",
  withoutCard: "架空の書き直し",
  withRemaining: "架空の書き直しのおかえり、{残り} から",
  expression: "default",
} as const satisfies WelcomeGreeting

const STARTED = {
  withCard: "架空の始めの挨拶、{札} から",
  withoutCard: "架空の始めの挨拶",
  expression: "default",
} as const satisfies WelcomeGreeting

const REACTIONS = {
  retrying: { withMark: "架空の{回数}回目", withoutMark: "架空の再試行", expression: "default" },
  failed: { text: "架空の失敗", expression: "default" },
  limited: { withMark: "架空の{時刻}まで", withoutMark: "架空の上限", expression: "default" },
  idle: { withMark: "架空の{札}から", withoutMark: "架空の待ち", expression: "default" },
} as const satisfies WrittenReactions

const GREETING_WRITTEN = greetingWritten(GREETING)

const REACTIONS_WRITTEN = {
  kind: "reactions-written",
  reactions: REACTIONS,
} as const satisfies WelcomeWritingEvent

describe("createWelcomeKeeper", () => {
  it("新規の代が書けた挨拶と反応の行を、同じセッションの続きへ戻る代で書かせずに流し直す", () => {
    const keeper = slotKeeper()
    const first = keeper.noteLaunched({ kind: "new" }, ignore)
    first.emit({ kind: "welcome-greeting-changed", state: { kind: "writing" } })
    first.observe(sessionInfo(S1))
    first.emit(GREETING_WRITTEN)
    first.emit(REACTIONS_WRITTEN)

    const back = recorded(keeper, S1)

    expect(back.replay(RESUME_VISIT)).toBe(true)
    expect(back.events).toEqual([GREETING_WRITTEN, REACTIONS_WRITTEN])
  })

  it("続きから迎える代では、覚えた挨拶が残りの差し込み口を持たなければ何も流さず、書かせる側に回す", () => {
    const keeper = slotKeeper()
    const first = keeper.noteLaunched({ kind: "new" }, ignore)
    first.observe(sessionInfo(S1))
    first.emit(greetingWritten(STARTED))
    first.emit(REACTIONS_WRITTEN)

    const resumed = recorded(keeper, S1)
    const started = recorded(keeper, S1)

    expect(resumed.replay(RESUME_VISIT)).toBe(false)
    expect(resumed.events).toEqual([])
    expect(started.replay(START_VISIT)).toBe(true)
    expect(started.events).toEqual([greetingWritten(STARTED), REACTIONS_WRITTEN])
  })

  it("書き手の出来事はその代の受け取る関数へそのまま流す", () => {
    const received: WelcomeWritingEvent[] = []
    const launch = slotKeeper().noteLaunched({ kind: "new" }, (event) => {
      received.push(event)
    })

    launch.emit(GREETING_WRITTEN)
    launch.emit(REACTIONS_WRITTEN)

    expect(received).toEqual([GREETING_WRITTEN, REACTIONS_WRITTEN])
  })

  it("雑談へ切り替えたあとに書き終えた挨拶も、戻る代で流し直す", () => {
    const keeper = slotKeeper()
    const first = keeper.noteLaunched({ kind: "resume", sessionId: S1 }, ignore)
    keeper.noteLaunched({ kind: "new" }, ignore)
    first.emit(GREETING_WRITTEN)

    const back = recorded(keeper, S1)

    expect(back.replay(RESUME_VISIT)).toBe(true)
    expect(back.events).toEqual([GREETING_WRITTEN])
  })

  it("/clear のあとは覚えた挨拶を外し、書き直した挨拶が書けたらそれを流し直す", () => {
    const keeper = slotKeeper()
    const first = keeper.noteLaunched({ kind: "resume", sessionId: S1 }, ignore)
    first.emit(GREETING_WRITTEN)
    first.emit(REACTIONS_WRITTEN)
    first.observe({ kind: "conversation-cleared" })

    expect(recorded(keeper, S1).replay(RESUME_VISIT)).toBe(false)

    first.emit(greetingWritten(REWRITTEN))
    const back = recorded(keeper, S1)
    back.replay(RESUME_VISIT)

    expect(back.events).toEqual([greetingWritten(REWRITTEN), REACTIONS_WRITTEN])
  })

  it("覚えていないセッション・新しく始める代・書けなかった挨拶では流し直さない", () => {
    const keeper = slotKeeper()
    const unwritten = keeper.noteLaunched({ kind: "resume", sessionId: S2 }, ignore)
    unwritten.emit({ kind: "welcome-greeting-changed", state: { kind: "unwritten" } })
    unwritten.emit(REACTIONS_WRITTEN)
    keeper.noteLaunched({ kind: "resume", sessionId: S1 }, ignore).emit(GREETING_WRITTEN)

    const restartedProcess = recorded(slotKeeper(), S1)
    const received: WelcomeWritingEvent[] = []
    const fresh = keeper.noteLaunched({ kind: "new" }, (event) => {
      received.push(event)
    })
    const notWritten = recorded(keeper, S2)

    expect(restartedProcess.replay(RESUME_VISIT)).toBe(false)
    expect(fresh.replay(START_VISIT)).toBe(false)
    expect(notWritten.replay(RESUME_VISIT)).toBe(false)
    expect([...restartedProcess.events, ...received, ...notWritten.events]).toEqual([])
  })

  it("番号1で覚えた挨拶は、番号2の同じセッションへ戻る代では流し直さず、番号1の口を引き直せば流し直す", () => {
    const keeper = createWelcomeKeeper<string>()
    const first = keeper.forSlot("1").noteLaunched({ kind: "resume", sessionId: S1 }, ignore)
    first.emit(GREETING_WRITTEN)

    const otherSlot = recorded(keeper.forSlot("2"), S1)
    const sameSlot = recorded(keeper.forSlot("1"), S1)

    expect(otherSlot.replay(RESUME_VISIT)).toBe(false)
    expect(otherSlot.events).toEqual([])
    expect(sameSlot.replay(RESUME_VISIT)).toBe(true)
    expect(sameSlot.events).toEqual([GREETING_WRITTEN])
  })
})

function slotKeeper(): SlotWelcomeKeeper {
  return createWelcomeKeeper<string>().forSlot("1")
}

/** 続きから `sessionId` へ戻る代を起こし、その代で受け取る関数に流れた出来事を `events` に貯める。 */
function recorded(
  keeper: SlotWelcomeKeeper,
  sessionId: SessionId,
): {
  readonly replay: (visit: WelcomeVisit) => boolean
  readonly events: readonly WelcomeWritingEvent[]
} {
  const events: WelcomeWritingEvent[] = []
  const launch = keeper.noteLaunched({ kind: "resume", sessionId }, (event) => {
    events.push(event)
  })
  return { replay: launch.replay, events }
}

function greetingWritten(greeting: WelcomeGreeting): WelcomeWritingEvent {
  return { kind: "welcome-greeting-changed", state: { kind: "written", greeting } }
}

function sessionInfo(sessionId: SessionId): SessionEvent {
  return {
    kind: "session-info",
    sessionId,
    model: undefined,
    permissionMode: undefined,
    slashCommands: [],
    terminalSlashCommands: [],
    skillNames: [],
    agentNames: [],
  }
}

function ignore(): void {
  // 受け取る関数が捨てる（閉じた代）。
}
