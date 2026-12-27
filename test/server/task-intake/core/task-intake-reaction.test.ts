import { describe, expect, it, vi } from "vitest"

import {
  type IntakeDraftResult,
  createTaskIntakeQueue,
} from "../../../../src/server/task-intake/core/task-intake-queue.ts"
import {
  createIntakeReaction,
  type IntakeReactionSession,
} from "../../../../src/server/task-intake/core/task-intake-reaction.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import type { TaskIntakeState } from "../../../../src/shared/task-intake/task-intake.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { checkedTaskIntakeRequestId } from "../../../fixture/task-intake.ts"

const SLOT = checkedSessionSlot(1)
const HOME = "/架空の本体"
const REQUEST_ID = checkedTaskIntakeRequestId("架空-1")
const OTHER = checkedSessionSlot(2)
const LINE = { text: "架空の一言", expression: "default" } as const

function fakeSession(chatMode = false) {
  const events: SessionEvent[] = []
  const state = { chatMode }
  const session: IntakeReactionSession = {
    state: () => state,
    generation: () => ({ emit: (event) => events.push(event) }),
  }
  return { session, events, state }
}

describe("受付の一言の流し先", () => {
  it("送信のときに選択していたセッションだけに1件流す", () => {
    const selected = fakeSession()
    const other = fakeSession()
    const sessions = new Map([
      [SLOT, selected.session],
      [OTHER, other.session],
    ])
    const react = createIntakeReaction((slot) => sessions.get(slot))(SLOT)

    react(LINE)

    expect(selected.events).toEqual([{ kind: "intake-reaction-voiced", line: LINE }])
    expect(other.events).toEqual([])
  })

  it("原稿が解決しない間は受理だけが返って何も流れず、失敗しても流れない", async () => {
    const selected = fakeSession()
    const draft = Promise.withResolvers<IntakeDraftResult>()
    const queue = createTaskIntakeQueue({
      now: () => 100,
      newId: () => REQUEST_ID,
      writeDraft: () => draft.promise,
      register: () => Promise.resolve({ kind: "registered" }),
      findRegistered: () => Promise.resolve(false),
      prepareReaction: createIntakeReaction(() => selected.session),
    })
    queue.setWorkplaces([{ home: HOME, homeName: "架空", slots: [SLOT], publishesToIssue: false }])
    const states: TaskIntakeState[] = []
    queue.subscribe((state) => states.push(state))

    expect(
      queue.submit({ text: "架空の依頼", workplace: { home: HOME }, voiceSlot: SLOT }),
    ).toEqual({ kind: "ok" })
    expect(selected.events).toEqual([])

    draft.resolve({ kind: "failed", reason: "not-written" })
    await vi.waitFor(() => {
      expect(states.at(-1)?.requests).toMatchObject([{ progress: { kind: "failed" } }])
    })
    expect(selected.events).toEqual([])
  })

  it("登録の完了までに雑談へ切り替わったセッションには流さない", () => {
    const selected = fakeSession()
    const react = createIntakeReaction(() => selected.session)(SLOT)
    selected.state.chatMode = true

    react(LINE)

    expect(selected.events).toEqual([])
  })

  it("閉じたセッションにも、同じ番号を引き継いだセッションにも流さない", () => {
    const selected = fakeSession()
    const successor = fakeSession()
    const sessions = new Map([[SLOT, selected.session]])
    const react = createIntakeReaction((slot) => sessions.get(slot))(SLOT)

    sessions.delete(SLOT)
    react(LINE)
    sessions.set(SLOT, successor.session)
    react(LINE)

    expect(selected.events).toEqual([])
    expect(successor.events).toEqual([])
  })
})
