import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { EVENT_BATCH_INTERVAL_MS } from "../../../../src/server/session/core/event/event-batch.ts"
import {
  type OverviewedSession,
  subscribeSessionOverviews,
} from "../../../../src/server/session/core/session-overview-subscription.ts"
import { createSessionRegistry } from "../../../../src/server/session/core/session-registry.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import type { SessionOverviewChange } from "../../../../src/shared/session/session-overview.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { characterChangedEvent } from "../../../fixture/character.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

const NOW = 60_000

function speech(text: string): SessionEvent {
  return { kind: "speech", text, expression: "default" }
}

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
      workplace: { cwd },
    } satisfies OverviewedSession,
    apply: (event: SessionEvent) => {
      state = applySessionEvent(state, event, 0)
      for (const listener of listeners) {
        listener()
      }
    },
    listenerCount: () => listeners.size,
  }
}

/** 架空の作業ツリー A・B の2件を並べたレジストリと、それを見る購読。 */
async function subscribeTwo() {
  const sessions = createSessionRegistry<OverviewedSession>()
  const first = createSession("/架空/A")
  const second = createSession("/架空/B")
  const { slot: firstSlot } = await sessions.add(async () => first.entry)
  const { slot: secondSlot } = await sessions.add(async () => second.entry)
  const received: SessionOverviewChange[] = []
  const unsubscribe = subscribeSessionOverviews({ sessions, now: () => NOW }, (change) =>
    received.push(change),
  )
  return { sessions, first, firstSlot, second, secondSlot, received, unsubscribe }
}

/** 流れた変化を、種類と、当たる番号（`all` は並び）だけにする。 */
function outlineOf(changes: readonly SessionOverviewChange[]): readonly unknown[] {
  return changes.map((change) => {
    switch (change.kind) {
      case "all":
        return ["all", change.overviews.map(({ slot }) => slot)]
      case "changed":
        return ["changed", change.overview.slot]
      case "removed":
      case "selected":
        return [change.kind, change.slot]
    }
  })
}

describe("subscribeSessionOverviews", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("購読すると、全件がレジストリの並びの順にその場で流れる", async () => {
    const { received } = await subscribeTwo()

    expect(received).toMatchObject([
      {
        kind: "all",
        overviews: [
          { slot: 1, cwd: "/架空/A", status: "none" },
          { slot: 2, cwd: "/架空/B", status: "none" },
        ],
      },
    ])
  })

  it("保存から戻す件は、戻し終えると同じ1つの変化で全件へ移り、戻せないと理由つきで残る", async () => {
    const sessions = createSessionRegistry<OverviewedSession>()
    const ONE = { slot: checkedSessionSlot(1), cwd: "/架空/A", chat: false }
    const TWO = { slot: checkedSessionSlot(2), cwd: "/架空/B", chat: true }
    sessions.reserve([TWO, ONE])
    const received: SessionOverviewChange[] = []
    subscribeSessionOverviews({ sessions, now: () => NOW }, (change) => received.push(change))

    sessions.giveUp(TWO.slot, "occupied")
    await sessions.restore(ONE.slot, async () => createSession("/架空/A").entry)

    expect(received).toMatchObject([
      {
        overviews: [],
        restorations: [
          { slot: 2, cwd: "/架空/B", state: { kind: "restoring" } },
          { slot: 1, cwd: "/架空/A", state: { kind: "restoring" } },
        ],
      },
      {
        overviews: [],
        restorations: [
          { slot: 2, state: { kind: "failed", reason: "occupied" } },
          { slot: 1, state: { kind: "restoring" } },
        ],
      },
      { overviews: [{ slot: 1 }], restorations: [{ slot: 2, state: { kind: "failed" } }] },
    ])
  })

  it("片方の状態が変わると、間隔のあいだの変化をまとめて、その番号の概況だけが1回流れる", async () => {
    const { second, received } = await subscribeTwo()

    second.apply(speech("架空のセリフ1"))
    second.apply(speech("架空のセリフ2"))
    expect(received).toHaveLength(1)
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)

    expect(received.slice(1)).toMatchObject([
      { kind: "changed", overview: { slot: 2, latestSpeech: "架空のセリフ2" } },
    ])
  })

  it("状態が変わっても、組んだ概況が前と同じなら流れない", async () => {
    const { first, received } = await subscribeTwo()

    first.apply({ kind: "partial-utterance", text: "架空の書きかけ" })
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)

    expect(outlineOf(received)).toEqual([["all", [1, 2]]])
  })

  it("外した番号は待たずに流れ、同じ番号で加え直すと、外れのあとに新しい並びの全件が流れる", async () => {
    const { sessions, first, firstSlot, received } = await subscribeTwo()
    first.apply(speech("外す直前の架空のセリフ"))

    sessions.remove(firstSlot)
    const added = createSession("/架空/C")
    await sessions.add(async () => added.entry)
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)

    expect(outlineOf(received)).toEqual([
      ["all", [1, 2]],
      ["removed", 1],
      ["all", [2, 1]],
    ])
    expect(received.at(-1)).toMatchObject({ overviews: [{ cwd: "/架空/B" }, { cwd: "/架空/C" }] })
  })

  it("購読のあとに加えた件の変化も流れ、外した件はもう見ない", async () => {
    const { sessions, first, firstSlot, received } = await subscribeTwo()
    const added = createSession("/架空/C")
    await sessions.add(async () => added.entry)
    sessions.remove(firstSlot)

    first.apply(characterChangedEvent())
    added.apply(characterChangedEvent())
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)

    expect(outlineOf(received)).toEqual([
      ["all", [1, 2]],
      ["all", [1, 2, 3]],
      ["removed", 1],
      ["changed", 3],
    ])
    expect(first.listenerCount()).toBe(0)
  })

  it("加えた件を選ぶと、並びの全件のあとに選んだ番号が流れ、その件の変化も続けて流れる", async () => {
    const { sessions, received } = await subscribeTwo()
    const added = createSession("/架空/C")
    const { slot } = await sessions.add(async () => added.entry)

    sessions.select(slot)
    added.apply(speech("架空のセリフ"))
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)

    expect(outlineOf(received).slice(1)).toEqual([
      ["all", [1, 2, 3]],
      ["selected", 3],
      ["changed", 3],
    ])
  })

  it("購読を外すと、待っていた変化もそのあとの変化も流れない", async () => {
    const { sessions, first, second, secondSlot, received, unsubscribe } = await subscribeTwo()
    first.apply(speech("架空のセリフ"))

    unsubscribe()
    vi.advanceTimersByTime(EVENT_BATCH_INTERVAL_MS)
    sessions.remove(secondSlot)

    expect(outlineOf(received)).toEqual([["all", [1, 2]]])
    expect([first.listenerCount(), second.listenerCount()]).toEqual([0, 0])
  })
})
