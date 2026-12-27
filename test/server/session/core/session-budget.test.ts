import { range } from "remeda"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { HibernationStanding } from "../../../../src/server/session/core/hibernation-hold.ts"
import {
  type BudgetedSession,
  type MemoryReading,
  parseMemoryReading,
  watchSessionBudget,
} from "../../../../src/server/session/core/session-budget.ts"

const GIB = 1024 ** 3
const CHECK_MS = 60_000

const HELD: HibernationStanding = { kind: "held" }
const ABSENT: HibernationStanding = { kind: "absent" }

function idleSince(since: number): HibernationStanding {
  return { kind: "idle", since }
}

function roomyMemory(gib: number): MemoryReading {
  return { kind: "read", totalBytes: gib * GIB, availablePercent: 70 }
}

describe("watchSessionBudget", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** 見張りを起こし、`checks` 回ぶんの間合いを進めて、休止した件の番号（並びの中の位置）を順に返す。 */
  async function hibernatedAfter(
    initial: readonly HibernationStanding[],
    readMemory: () => Promise<MemoryReading>,
    checks = 1,
  ): Promise<readonly number[]> {
    const standings = [...initial]
    const hibernated: number[] = []
    const sessions = initial.map((_, index): BudgetedSession => ({
      hibernationStanding: () => standings[index] ?? ABSENT,
      hibernate: () => {
        hibernated.push(index)
        standings[index] = ABSENT
      },
    }))
    watchSessionBudget({ sessions: () => sessions, readMemory })
    await vi.advanceTimersByTimeAsync(CHECK_MS * checks)
    return hibernated
  }

  it("起きている件数が上限を超えたぶんだけ、手すきの時間が長い順に休止する", async () => {
    const standings = [idleSince(300), HELD, idleSince(100), HELD, idleSince(200), ABSENT]

    expect(await hibernatedAfter(standings, () => Promise.resolve(roomyMemory(6)))).toEqual([2, 4])
  })

  it.each([
    { gib: 16, limit: 8 },
    { gib: 8, limit: 4 },
    { gib: 1, limit: 1 },
  ])("物理メモリ $gib GiB では $limit 件まで休止せず、次の1件で1件休止する", async (scene) => {
    const idle = (count: number) => range(0, count).map(idleSince)
    const readMemory = () => Promise.resolve(roomyMemory(scene.gib))

    expect(await hibernatedAfter(idle(scene.limit), readMemory)).toEqual([])
    expect(await hibernatedAfter(idle(scene.limit + 1), readMemory)).toEqual([0])
  })

  it.each([
    { availablePercent: 15, hibernated: [] },
    { availablePercent: 14, hibernated: [3] },
    { availablePercent: 13, hibernated: [3, 2] },
  ])(
    "件数が上限の中でも、空きが $availablePercent% なら 15% までの不足分を休止する",
    async ({ availablePercent, hibernated }) => {
      const standings = [idleSince(400), idleSince(300), idleSince(200), idleSince(100), HELD]

      expect(
        await hibernatedAfter(standings, () =>
          Promise.resolve({ kind: "read", totalBytes: 16 * GIB, availablePercent }),
        ),
      ).toEqual(hibernated)
    },
  )

  it("休止できる件が足りなければ、ある分だけ休止する", async () => {
    const readMemory = () =>
      Promise.resolve<MemoryReading>({ kind: "read", totalBytes: 16 * GIB, availablePercent: 0 })

    expect(await hibernatedAfter([HELD, idleSince(100), HELD], readMemory)).toEqual([1])
    expect(await hibernatedAfter([HELD, HELD], readMemory)).toEqual([])
  })

  it("メモリを読めなかった回は何も休止せず、次の回に読み直す", async () => {
    const unreadOnce = () => {
      const readings: MemoryReading[] = [{ kind: "unread" }]
      return () => Promise.resolve(readings.shift() ?? roomyMemory(1))
    }
    const standings = [idleSince(200), idleSince(100)]

    expect(await hibernatedAfter(standings, unreadOnce(), 1)).toEqual([])
    expect(await hibernatedAfter(standings, unreadOnce(), 2)).toEqual([1])
  })

  it("メモリを読み終えるまで、次の読みを始めない", async () => {
    const reading = Promise.withResolvers<MemoryReading>()
    const readMemory = vi.fn<() => Promise<MemoryReading>>(() => reading.promise)

    await hibernatedAfter([], readMemory, 3)
    expect(readMemory).toHaveBeenCalledTimes(1)

    reading.resolve({ kind: "unread" })
    await vi.advanceTimersByTimeAsync(CHECK_MS)
    expect(readMemory).toHaveBeenCalledTimes(2)
  })
})

describe("parseMemoryReading", () => {
  it("総量と空きの割合の2行を読む", () => {
    expect(parseMemoryReading("17179869184\n70\n")).toEqual({
      kind: "read",
      totalBytes: 16 * GIB,
      availablePercent: 70,
    })
  })

  it.each([
    "",
    "17179869184\n",
    "0\n70\n",
    "17179869184\n101\n",
    "17179869184\n-1\n",
    "架空\n70\n",
  ])("2つの値が揃わない・範囲の外なら unread（%j）", (output) => {
    expect(parseMemoryReading(output)).toEqual({ kind: "unread" })
  })
})
