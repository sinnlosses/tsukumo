import { describe, expect, it } from "vitest"

import type { SavedSession } from "../../../../src/server/session/core/saved-session.ts"
import {
  keepSessionRegistrySaved,
  type SaveableSession,
} from "../../../../src/server/session/core/session-registry-save.ts"
import { createSessionRegistry } from "../../../../src/server/session/core/session-registry.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { characterChangedEvent, characterPackName } from "../../../fixture/character.ts"
import { createStubDriver } from "../../../fixture/session-driver.ts"
import { requestEvent, sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { createSessionManager } from "../../../fixture/session-manager.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

const CWD = "/架空/作業ツリー"

function createSession(cwd: string) {
  let state = INITIAL_SESSION_STATE
  const listeners = new Set<() => void>()
  return {
    entry: {
      manager: {
        commandSession: { state: () => state },
        watchState: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
      },
      // 端末の環境は行に写さない。
      workplace: { cwd, inheritedEnv: { FICTIONAL_SECRET: "架空の環境の値" } },
    } satisfies SaveableSession & { workplace: { inheritedEnv: Record<string, string> } },
    apply: (event: SessionEvent) => {
      state = applySessionEvent(state, event, 0)
      for (const listener of listeners) {
        listener()
      }
    },
    listenerCount: () => listeners.size,
  }
}

async function saveOne() {
  const sessions = createSessionRegistry<SaveableSession>()
  const session = createSession(CWD)
  const { slot } = await sessions.add(async () => session.entry)
  const written: (readonly SavedSession[])[] = []
  const save = () => keepSessionRegistrySaved({ sessions, write: (rows) => written.push(rows) })
  return { sessions, session, slot, written, save, stop: save() }
}

const tickEnd = () => Promise.resolve()

describe("keepSessionRegistrySaved", () => {
  it("加える・外す・パック・モード・ID の変化ごとに全体を書き、セリフだけの変化では書かない", async () => {
    const { sessions, session, slot, written } = await saveOne()
    const first = { slot: 1, cwd: CWD, chat: false }
    expect(written).toEqual([[first]])

    session.apply(characterChangedEvent({ pack: characterPackName("kagami") }))
    await tickEnd()
    session.apply({ kind: "chat-mode-changed", chat: true })
    await tickEnd()
    session.apply(sessionInfoEvent({ sessionId: checkedSessionId("s-9") }))
    await tickEnd()
    session.apply({ kind: "speech", text: "架空のセリフ", expression: "default" })
    await tickEnd()
    const known = { slot: 1, cwd: CWD, pack: "kagami", chat: true, sessionId: "s-9" }
    expect(written.slice(1)).toEqual([
      [{ ...first, pack: "kagami" }],
      [{ ...first, pack: "kagami", chat: true }],
      [known],
    ])

    await sessions.add(async () => createSession("/架空/B").entry)
    await tickEnd()
    sessions.remove(slot)
    await tickEnd()
    const second = { slot: 2, cwd: "/架空/B", chat: false }
    expect(written.slice(4)).toEqual([[known, second], [second]])
    expect(session.listenerCount()).toBe(0)
  })

  it("依頼の文と作業場所の環境の値は、書く行に入らない", async () => {
    const { session, written } = await saveOne()

    session.apply(requestEvent("架空の依頼の文"))
    session.apply(sessionInfoEvent())
    await tickEnd()

    expect(written.flat().flatMap((row) => Object.keys(row))).toEqual([
      "slot",
      "cwd",
      "chat",
      "slot",
      "cwd",
      "chat",
      "sessionId",
    ])
    expect(JSON.stringify(written)).not.toMatch(/架空の依頼の文|架空の環境の値/u)
  })

  it("止めると待っていた変化を書き、そのあとの変化は書かず、呼び直すといまの姿から書く", async () => {
    const { session, written, save, stop } = await saveOne()

    session.apply({ kind: "chat-mode-changed", chat: true })
    stop()
    expect(written.at(-1)).toMatchObject([{ chat: true }])

    session.apply({ kind: "chat-mode-changed", chat: false })
    await tickEnd()
    expect(written).toHaveLength(2)

    save()
    expect(written.at(-1)).toMatchObject([{ chat: false }])
  })

  it("戻す途中の行と戻せなかった行は読んだ値のまま書き、行を消すと書く行からも消える", async () => {
    const sessions = createSessionRegistry<SaveableSession>()
    const occupied: SavedSession = {
      slot: checkedSessionSlot(3),
      cwd: CWD,
      pack: characterPackName("kagami"),
      chat: true,
      sessionId: checkedSessionId("s-3"),
    }
    const later: SavedSession = { slot: checkedSessionSlot(1), cwd: "/架空/B", chat: false }
    sessions.reserve([occupied, later])
    const written: (readonly SavedSession[])[] = []
    keepSessionRegistrySaved({ sessions, write: (rows) => written.push(rows) })
    expect(written).toEqual([[occupied, later]])

    sessions.giveUp(occupied.slot, "occupied")
    await tickEnd()
    expect(written).toHaveLength(1)

    sessions.dismiss(occupied.slot)
    await tickEnd()
    expect(written.slice(1)).toEqual([[later]])
  })

  it("ID を指した最初の代と起こし直しは、一覧を読み終える前から行に ID があり、パックの欠けた行も書かない", async () => {
    const sessions = createSessionRegistry<SaveableSession>()
    const written: (readonly SavedSession[])[] = []
    keepSessionRegistrySaved({ sessions, write: (rows) => written.push(rows) })
    const stub = createStubDriver()
    const manager = createSessionManager({
      firstLaunch: {
        selection: { by: "initial" },
        chat: false,
        resume: { by: "id", sessionId: checkedSessionId("first-session") },
      },
      launchSession: (onEvent) => {
        onEvent(characterChangedEvent({ pack: characterPackName("kagami") }))
        return Promise.resolve(stub.driver)
      },
    })
    await sessions.add(async () => ({ manager, workplace: { cwd: CWD } }))
    await tickEnd()

    await manager.commandSession.restart({
      selection: { by: "current" },
      chat: false,
      resume: { by: "id", sessionId: checkedSessionId("switched-session") },
    })
    await tickEnd()

    const row = { slot: 1, cwd: CWD, pack: "kagami", chat: false }
    expect(written).toEqual([
      [],
      [{ ...row, sessionId: "first-session" }],
      [{ ...row, sessionId: "switched-session" }],
    ])
  })
})
