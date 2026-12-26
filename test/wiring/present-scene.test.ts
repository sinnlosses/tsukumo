import { describe, expect, it } from "vitest"

import type { DoneTodayRead } from "../../src/server/session-driver/core/present-scene.ts"
import { wirePresentScene } from "../../src/wiring/present-scene.ts"

// 値はすべて架空。待ちは手で解く約束で置き換える。

function wireWith(doneToday: () => Promise<DoneTodayRead>) {
  const waits: (() => void)[] = []
  const wired = wirePresentScene({
    doneToday,
    nextTask: () => ({ kind: "none" }),
    draftBacklog: () => ({ kind: "unknown" }),
    experienceMetric: { append: () => {}, readRange: () => [] },
    wait: () =>
      new Promise<void>((resolve) => {
        waits.push(resolve)
      }),
  })
  return { wired, expire: () => waits.forEach((resolve) => resolve()) }
}

describe("wirePresentScene", () => {
  it("今日終えた数の読みが待ちより遅ければ unknown", async () => {
    const { wired, expire } = wireWith(() => new Promise<DoneTodayRead>(() => {}))
    const read = wired.sourceOf(Promise.resolve([])).doneToday()

    expire()

    expect(await read).toEqual({ kind: "unknown" })
  })

  it("待ちより先に読めれば、読めた数", async () => {
    const { wired } = wireWith(() => Promise.resolve({ kind: "known", count: 3 }))

    expect(await wired.sourceOf(Promise.resolve([])).doneToday()).toEqual({
      kind: "known",
      count: 3,
    })
  })

  it("続きの依頼の時刻を、時刻の昇順で返す", async () => {
    const { wired } = wireWith(() => Promise.resolve({ kind: "unknown" }))
    const request = (at: number) => ({
      event: { kind: "request" as const, text: "架空の依頼", images: [], documents: [] },
      time: { kind: "known" as const, at },
      promptImages: [],
    })

    const source = wired.sourceOf(Promise.resolve([request(30), request(10), request(20)]))

    expect(await source.earlierRequestTimes()).toEqual([10, 20, 30])
    expect(await source.earlierRequestTimes()).toEqual([10, 20, 30])
  })

  it("turn-finished で今日終えた数を1回読んでおく", () => {
    const reads: string[] = []
    const { wired } = wireWith(() => {
      reads.push("read")
      return Promise.resolve({ kind: "unknown" })
    })

    wired.observe({ kind: "turn-started" })
    wired.observe({ kind: "turn-finished", outcome: { kind: "completed" } })

    expect(reads).toEqual(["read"])
  })
})
