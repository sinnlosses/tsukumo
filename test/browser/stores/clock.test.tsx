import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"

import { useClockText, useNowWhile } from "../../../src/browser/stores/clock.ts"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("useNowWhile", () => {
  it("購読者が2つ居ても setInterval は1本", () => {
    const spy = vi.spyOn(globalThis, "setInterval")
    renderHook(() => useNowWhile(true))
    renderHook(() => useNowWhile(true))

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(spy).toHaveBeenCalledTimes(1)
  })

  it("購読者が居なくなると時計が止まる", () => {
    const first = renderHook(() => useNowWhile(true))
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(vi.getTimerCount()).toBe(1)

    first.unmount()

    expect(vi.getTimerCount()).toBe(0)
  })

  it("active が false のあいだは時計を立てない", () => {
    renderHook(() => useNowWhile(false))

    expect(vi.getTimerCount()).toBe(0)
  })

  describe("ページが隠れているとき", () => {
    function setHidden(hidden: boolean): void {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden })
      document.dispatchEvent(new Event("visibilitychange"))
    }

    afterEach(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: false })
    })

    it("隠れた状態で購読しても刻まない", () => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true })
      const { result } = renderHook(() => useNowWhile(true))
      const before = result.current

      act(() => {
        vi.advanceTimersByTime(5000)
      })

      expect(vi.getTimerCount()).toBe(0)
      expect(result.current).toBe(before)
    })

    it("表に戻ると直ちに1回刻み、以後は秒の境目ごとに刻む", () => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true })
      const { result } = renderHook(() => useNowWhile(true))
      const before = result.current
      act(() => {
        vi.advanceTimersByTime(5000)
      })

      act(() => {
        setHidden(false)
      })
      const returned = result.current
      expect(returned).toBeGreaterThan(before)

      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(result.current).toBeGreaterThan(returned)
      const afterFirst = result.current
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(result.current).toBeGreaterThan(afterFirst)
    })

    it("購読者が0なら表に戻っても刻まない", () => {
      const { unmount } = renderHook(() => useNowWhile(true))
      unmount()

      act(() => {
        setHidden(true)
        setHidden(false)
      })

      expect(vi.getTimerCount()).toBe(0)
    })

    it("見えている間に隠れると進行中のタイマーが止まる", () => {
      renderHook(() => useNowWhile(true))
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(vi.getTimerCount()).toBe(1)

      act(() => {
        setHidden(true)
      })

      expect(vi.getTimerCount()).toBe(0)
    })
  })

  it("刻むたびに値が進む", () => {
    const { result } = renderHook(() => useNowWhile(true))
    const before = result.current

    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(result.current).toBeGreaterThan(before)
  })
})

describe("useClockText", () => {
  const START = 600_000

  beforeEach(() => {
    vi.setSystemTime(START)
  })

  /** `since` からの分の字。描いた字を古い順に集める。 */
  function renderMinutes(since: number) {
    const drawn: string[] = []
    const hook = renderHook(
      (props: { readonly active: boolean; readonly since: number }) => {
        const text = useClockText(props.active, (now) =>
          String(Math.max(0, Math.floor((now - props.since) / 60_000))),
        )
        drawn.push(text)
        return text
      },
      { initialProps: { active: true, since } },
    )
    return { ...hook, drawn }
  }

  it("字が変わらない刻みでは描き直さず、変わる刻みで描き直す", () => {
    const { drawn } = renderMinutes(START)
    act(() => {
      vi.advanceTimersByTime(59_000)
    })
    const beforeMinute = drawn.length

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(beforeMinute).toBe(1)
    expect(drawn.at(-1)).toBe("1")
  })

  it("起点が替わった描画で、刻みを待たずに字が替わる", () => {
    const { result, rerender } = renderMinutes(START - 300_000)
    expect(result.current).toBe("5")

    rerender({ active: true, since: START })

    expect(result.current).toBe("0")
  })

  it("止まっているあいだに過ぎた時間を、動き始めた時点で取り戻す", () => {
    const { result, rerender } = renderMinutes(START)
    rerender({ active: false, since: START })
    act(() => {
      vi.advanceTimersByTime(180_000)
    })
    expect(result.current).toBe("0")

    rerender({ active: true, since: START })

    expect(result.current).toBe("3")
  })

  it("active が false のあいだと隠れたタブでは時計を立てない", () => {
    onTestFinished(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: false })
    })
    const { rerender } = renderMinutes(START)
    rerender({ active: false, since: START })
    expect(vi.getTimerCount()).toBe(0)

    Object.defineProperty(document, "hidden", { configurable: true, value: true })
    rerender({ active: true, since: START })

    expect(vi.getTimerCount()).toBe(0)
  })
})
