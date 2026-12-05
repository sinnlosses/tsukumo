import { cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest"

import { useDebouncedCallback } from "../../../src/browser/hooks/use-debounced-callback.ts"

const DELAY_MS = 1000

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("useDebouncedCallback のページを離れる前の書き出し", () => {
  it.each([
    ["pagehide", () => window.dispatchEvent(new Event("pagehide"))],
    ["隠れた visibilitychange", () => setPageHidden(true)],
  ])("%s で待機中の値を待たずに渡し、そのあと重ねて渡さない", (_signal, leave) => {
    const { callback, call } = renderDebounced()
    call("draft", 1)
    call("draft", 2)
    call("accent", 3)

    leave()

    expect(callback.mock.calls).toEqual([
      ["draft", 2],
      ["accent", 3],
    ])

    leave()
    window.dispatchEvent(new Event("pagehide"))
    vi.advanceTimersByTime(DELAY_MS)

    expect(callback).toHaveBeenCalledTimes(2)
  })

  it("見えるようになった visibilitychange では渡さず、間が過ぎたときに1回だけ渡す", () => {
    const { callback, call } = renderDebounced()
    call("draft", 1)

    setPageHidden(false)

    expect(callback).not.toHaveBeenCalled()

    vi.advanceTimersByTime(DELAY_MS)

    expect(callback.mock.calls).toEqual([["draft", 1]])
  })
})

function renderDebounced(): {
  readonly callback: Mock<(key: string, value: number) => void>
  readonly call: (key: string, value: number) => void
} {
  const callback = vi.fn<(key: string, value: number) => void>()
  const view = renderHook(() => useDebouncedCallback(callback, DELAY_MS))
  return { callback, call: view.result.current }
}

function setPageHidden(hidden: boolean): void {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden)
  document.dispatchEvent(new Event("visibilitychange"))
}
