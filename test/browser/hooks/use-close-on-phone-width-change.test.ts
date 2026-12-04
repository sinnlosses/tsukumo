import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useCloseOnPhoneWidthChange } from "../../../src/browser/hooks/use-close-on-phone-width-change.ts"
import { stubMediaQuery } from "../phone-width.ts"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useCloseOnPhoneWidthChange", () => {
  it("開いているあいだは、狭い画面の境を広がる向きにも狭まる向きにもまたぐと閉じる", () => {
    const media = stubMediaQuery(true)
    const onClose = vi.fn<() => void>()
    renderHook(() => {
      useCloseOnPhoneWidthChange(true, onClose)
    })

    act(() => {
      media.change(false)
    })
    expect(onClose).toHaveBeenCalledTimes(1)

    act(() => {
      media.change(true)
    })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it("閉じているあいだは、境をまたいでも閉じない", () => {
    const media = stubMediaQuery(false)
    const onClose = vi.fn<() => void>()
    renderHook(() => {
      useCloseOnPhoneWidthChange(false, onClose)
    })

    act(() => {
      media.change(true)
    })
    act(() => {
      media.change(false)
    })

    expect(onClose).not.toHaveBeenCalled()
  })
})
