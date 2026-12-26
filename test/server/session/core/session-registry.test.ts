import { describe, expect, it } from "vitest"

import {
  createSessionRegistry,
  type SessionRegistryChange,
} from "../../../../src/server/session/core/session-registry.ts"
import type { SessionSlot } from "../../../../src/shared/session/session-slot.ts"
import { sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { startManagerWithStub, waitForBatch } from "../../../fixture/session-manager.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

describe("createSessionRegistry", () => {
  it("加えた件は番号 1・2・3 を取り、加えた順に並ぶ", async () => {
    const registry = createSessionRegistry<string>()

    await registry.add(async () => "一")
    await registry.add(async () => "二")
    await registry.add(async () => "三")

    expect(registry.entries()).toEqual([
      { slot: 1, entry: "一" },
      { slot: 2, entry: "二" },
      { slot: 3, entry: "三" },
    ])
  })

  it("外した番号は次に加えた件が取り、その件は並びの末尾に来る", async () => {
    const registry = createSessionRegistry<string>()
    await registry.add(async () => "一")
    const second = await registry.add(async () => "二")
    await registry.add(async () => "三")

    expect(registry.remove(second.slot)).toBe("二")
    await registry.add(async () => "四")

    expect(registry.entries()).toEqual([
      { slot: 1, entry: "一" },
      { slot: 3, entry: "三" },
      { slot: 2, entry: "四" },
    ])
  })

  it("作り終える前に重なった2つの add は別の番号を取る", async () => {
    const registry = createSessionRegistry<string>()
    const firstCreated = Promise.withResolvers<string>()

    const first = registry.add(() => firstCreated.promise)
    const second = registry.add(async (slot) => `番号 ${slot}`)
    firstCreated.resolve("一")

    expect((await first).slot).toBe(1)
    expect(await second).toEqual({ slot: 2, entry: "番号 2" })
  })

  it("作る関数が失敗すると同じ失敗で拒否し、空いた番号を次の add が取る", async () => {
    const registry = createSessionRegistry<string>()
    const failure = new Error("起こせない")

    await expect(
      registry.add(async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
    const added = await registry.add(async () => "一")

    expect(added.slot).toBe(1)
    expect(registry.entries()).toEqual([{ slot: 1, entry: "一" }])
  })

  it("無い番号の remove は何も返さない", async () => {
    const registry = createSessionRegistry<string>()
    const { slot } = await registry.add(async () => "一")
    registry.remove(slot)

    expect(registry.remove(slot)).toBeUndefined()
    expect(registry.entries()).toEqual([])
  })

  it("作り途中の番号の remove は何も返さず、作り終えた件は並びに残る", async () => {
    const registry = createSessionRegistry<string>()
    const creating = Promise.withResolvers<string>()
    const creatingSlot = Promise.withResolvers<SessionSlot>()

    const pending = registry.add((slot) => {
      creatingSlot.resolve(slot)
      return creating.promise
    })

    expect(registry.remove(await creatingSlot.promise)).toBeUndefined()
    expect(registry.entries()).toEqual([])
    creating.resolve("一")
    await pending
    expect(registry.entries()).toEqual([{ slot: 1, entry: "一" }])
  })

  it("find は番号の1件を返し、作り途中・外した番号には何も返さない", async () => {
    const registry = createSessionRegistry<string>()
    const creating = Promise.withResolvers<string>()
    const creatingSlot = Promise.withResolvers<SessionSlot>()

    const pending = registry.add((slot) => {
      creatingSlot.resolve(slot)
      return creating.promise
    })
    const slot = await creatingSlot.promise
    expect(registry.find(slot)).toBeUndefined()

    creating.resolve("一")
    await pending
    expect(registry.find(slot)).toBe("一")

    registry.remove(slot)
    expect(registry.find(slot)).toBeUndefined()
  })

  it("watch は加えた件と外した番号を1回ずつ知らせ、作り損ねた件と、外したあとの変化は知らせない", async () => {
    const registry = createSessionRegistry<string>()
    const changes: SessionRegistryChange<string>[] = []
    const unwatch = registry.watch((change) => changes.push(change))

    const { slot } = await registry.add(async () => "一")
    await registry.add(() => Promise.reject(new Error("起こせない"))).catch(() => {})
    registry.remove(slot)
    registry.remove(slot)
    expect(changes).toEqual([
      { kind: "added", added: { slot: 1, entry: "一" } },
      { kind: "removed", slot: 1 },
    ])

    unwatch()
    await registry.add(async () => "二")
    expect(changes).toHaveLength(2)
  })

  it("select は加えてある件だけを知らせる", async () => {
    const registry = createSessionRegistry<string>()
    const { slot } = await registry.add(async () => "一")
    const changes: SessionRegistryChange<string>[] = []
    registry.watch((change) => changes.push(change))

    registry.select(slot)
    registry.select(checkedSessionSlot(2))

    expect(changes).toEqual([{ kind: "selected", slot }])
  })

  it("番号1で雑談へ起こし直して覚えた仕事の直前のセッションは、番号2の直前のセッションに出ない", async () => {
    const registry = createSessionRegistry<ReturnType<typeof startManagerWithStub>>()
    const first = await registry.add(async () => startManagerWithStub())
    const second = await registry.add(async () => startManagerWithStub())
    const workSession = checkedSessionId("work-session")
    first.entry.stub.emit(sessionInfoEvent({ sessionId: workSession }))
    await waitForBatch()

    await first.entry.manager.commandSession.restart({
      selection: { by: "current" },
      chat: true,
      resume: { by: "new" },
    })

    expect(first.entry.manager.commandSession.modeSession(false)).toEqual({
      kind: "remembered",
      sessionId: workSession,
    })
    expect(second.entry.manager.commandSession.modeSession(false)).toEqual({ kind: "none" })
  })
})
