import { renderHook } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useDismissSignal } from "../../../src/browser/hooks/use-dismiss-signal.ts"
import { isOverlayOpen } from "../../../src/browser/lib/open-overlay.ts"

afterEach(() => {
  vi.restoreAllMocks()
})

function mountRoot(): { readonly root: HTMLElement; readonly inside: HTMLElement } {
  const root = document.createElement("div")
  const inside = document.createElement("button")
  root.append(inside)
  document.body.append(root)
  return { root, inside }
}

describe("useDismissSignal", () => {
  it("開いているあいだだけ、外での pointerdown と Esc で閉じる合図を出し、面の登録も開いているあいだだけ", () => {
    const { root, inside } = mountRoot()
    const rootRef = createRef<HTMLElement>()
    rootRef.current = root
    const onDismiss = vi.fn<(cause: string) => void>()
    const view = renderHook(
      ({ open }) => {
        useDismissSignal({ open, rootRefs: [rootRef], onDismiss })
      },
      { initialProps: { open: false } },
    )
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(onDismiss).not.toHaveBeenCalled()
    expect(isOverlayOpen()).toBe(false)

    view.rerender({ open: true })
    expect(isOverlayOpen()).toBe(true)
    inside.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(onDismiss).not.toHaveBeenCalled()
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(onDismiss).toHaveBeenLastCalledWith("outside")
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(onDismiss).toHaveBeenLastCalledWith("escape")
    expect(onDismiss).toHaveBeenCalledTimes(2)

    view.rerender({ open: false })
    expect(isOverlayOpen()).toBe(false)
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(onDismiss).toHaveBeenCalledTimes(2)
    root.remove()
  })

  it("root を2つ渡したら、どちらの中の pointerdown でも出さず、どちらにも入らない pointerdown で出す", () => {
    const first = mountRoot()
    const second = mountRoot()
    const firstRef = createRef<HTMLElement>()
    const secondRef = createRef<HTMLElement>()
    firstRef.current = first.root
    secondRef.current = second.root
    const onDismiss = vi.fn<(cause: string) => void>()
    const view = renderHook(() => {
      useDismissSignal({ open: true, rootRefs: [firstRef, secondRef], onDismiss })
    })

    first.inside.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    second.inside.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(onDismiss).not.toHaveBeenCalled()
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(onDismiss).toHaveBeenCalledWith("outside")
    view.unmount()
    first.root.remove()
    second.root.remove()
  })

  it("focusOutside が真なら、root の外の要素がフォーカスを受けると outside を出し、中の要素では出さない", () => {
    const { root, inside } = mountRoot()
    const outside = document.createElement("button")
    document.body.append(outside)
    const rootRef = createRef<HTMLElement>()
    rootRef.current = root
    const onDismiss = vi.fn<(cause: string) => void>()
    const view = renderHook(() => {
      useDismissSignal({ open: true, rootRefs: [rootRef], focusOutside: true, onDismiss })
    })

    inside.focus()
    expect(onDismiss).not.toHaveBeenCalled()
    outside.focus()
    expect(onDismiss).toHaveBeenCalledWith("outside")
    view.unmount()
    root.remove()
    outside.remove()
  })

  it("focusOutside を渡さなければ、root の外の要素がフォーカスを受けても出さない", () => {
    const { root } = mountRoot()
    const outside = document.createElement("button")
    document.body.append(outside)
    const rootRef = createRef<HTMLElement>()
    rootRef.current = root
    const onDismiss = vi.fn<(cause: string) => void>()
    const view = renderHook(() => {
      useDismissSignal({ open: true, rootRefs: [rootRef], onDismiss })
    })

    outside.focus()
    expect(onDismiss).not.toHaveBeenCalled()
    view.unmount()
    root.remove()
    outside.remove()
  })

  it("onDismiss が変わっても張り直さず、最新の onDismiss が呼ばれる", () => {
    const rootRef = createRef<HTMLElement>()
    const add = vi.spyOn(document, "addEventListener")
    const remove = vi.spyOn(document, "removeEventListener")
    const first = vi.fn<(cause: string) => void>()
    const second = vi.fn<(cause: string) => void>()
    const view = renderHook(
      ({ onDismiss }) => {
        useDismissSignal({ open: true, rootRefs: [rootRef], onDismiss })
      },
      { initialProps: { onDismiss: first } },
    )
    const added = add.mock.calls.length
    view.rerender({ onDismiss: second })
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith("escape")
    expect(add.mock.calls.length).toBe(added)
    expect(remove).not.toHaveBeenCalled()
    view.unmount()
    expect(isOverlayOpen()).toBe(false)
  })
})
