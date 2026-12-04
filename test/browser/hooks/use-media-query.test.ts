import { act, renderHook } from "@testing-library/react"
import { StrictMode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useMediaQuery } from "../../../src/browser/hooks/use-media-query.ts"
import { stubMediaQuery } from "../phone-width.ts"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useMediaQuery", () => {
  it("今の答えを返し、変化に追随する", () => {
    const media = stubMediaQuery(false)
    const view = renderHook(() => useMediaQuery("(max-width: 1px)"))
    expect(view.result.current).toBe(false)
    act(() => {
      media.change(true)
    })
    expect(view.result.current).toBe(true)
  })

  it("外れると購読を解く", () => {
    const media = stubMediaQuery(false)
    const view = renderHook(() => useMediaQuery("(max-width: 1px)"))
    expect(media.listening()).toBe(1)
    view.unmount()
    expect(media.listening()).toBe(0)
  })

  it("setup→cleanup→setup のやり直しで、購読が1つだけ残る", () => {
    const media = stubMediaQuery(false)
    const view = renderHook(() => useMediaQuery("(max-width: 1px)"), { wrapper: StrictMode })
    expect(media.listening()).toBe(1)
    act(() => {
      media.change(true)
    })
    expect(view.result.current).toBe(true)
    view.unmount()
    expect(media.listening()).toBe(0)
  })
})
