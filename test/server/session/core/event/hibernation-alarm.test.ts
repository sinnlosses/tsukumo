import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createHibernationAlarm } from "../../../../../src/server/session/core/event/hibernation-alarm.ts"

const AFTER_MS = 30 * 60_000

describe("createHibernationAlarm", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** 手で進める時計で作った目覚まし。`lag` は時計をタイマーより遅らせる量（タイマーが時計より早く発火する場合を作る）。 */
  function alarm(): {
    readonly rings: () => number
    readonly observe: (holds: boolean) => void
    readonly cancel: () => void
    readonly advance: (ms: number) => void
    readonly lag: (ms: number) => void
  } {
    let clock = 0
    let lagMs = 0
    let count = 0
    const created = createHibernationAlarm({
      now: () => clock - lagMs,
      afterMs: AFTER_MS,
      ring: () => {
        count += 1
      },
    })
    return {
      rings: () => count,
      observe: created.observe,
      cancel: created.cancel,
      advance: (ms) => {
        clock += ms
        vi.advanceTimersByTime(ms)
      },
      lag: (ms) => {
        lagMs = ms
      },
    }
  }

  it("止める場合に当たらなくなってから休止までの時間が過ぎたら1回鳴る", () => {
    const { rings, observe, advance } = alarm()

    observe(false)
    advance(AFTER_MS - 1)
    expect(rings()).toBe(0)
    advance(1)
    expect(rings()).toBe(1)

    advance(AFTER_MS * 3)
    expect(rings()).toBe(1)
  })

  it("当たらないままの observe では数え直さない", () => {
    const { rings, observe, advance } = alarm()

    observe(false)
    advance(AFTER_MS - 1000)
    observe(false)
    advance(1000)

    expect(rings()).toBe(1)
  })

  it("当たれば止め、次に当たらなくなった時刻から数え直す", () => {
    const { rings, observe, advance } = alarm()

    observe(false)
    advance(AFTER_MS - 1000)
    observe(true)
    advance(5000)
    expect(rings()).toBe(0)

    observe(false)
    advance(AFTER_MS - 1)
    expect(rings()).toBe(0)
    advance(1)
    expect(rings()).toBe(1)
  })

  it("鳴ったあとは、当たってから当たらなくなるまで鳴らし直さない", () => {
    const { rings, observe, advance } = alarm()
    observe(false)
    advance(AFTER_MS)

    observe(false)
    advance(AFTER_MS)
    expect(rings()).toBe(1)

    observe(true)
    observe(false)
    advance(AFTER_MS)
    expect(rings()).toBe(2)
  })

  it("止めたら鳴らない", () => {
    const { rings, observe, cancel, advance } = alarm()

    observe(false)
    cancel()
    advance(AFTER_MS * 2)

    expect(rings()).toBe(0)
  })

  it("タイマーが時計より早く発火したら、時計が休止の時刻に届くまで鳴らさない", () => {
    const { rings, observe, advance, lag } = alarm()

    observe(false)
    lag(1)
    advance(AFTER_MS)
    expect(rings()).toBe(0)
    advance(1)
    expect(rings()).toBe(1)
  })
})
