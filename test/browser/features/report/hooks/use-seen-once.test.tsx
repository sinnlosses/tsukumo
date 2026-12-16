import { act, cleanup, render } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useSeenOnce } from "../../../../../src/browser/features/report/hooks/use-seen-once.ts"
import { revealUnseen } from "../../../../../src/browser/features/report/seen-reveal.ts"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"

function Probe({ pending = false }: { readonly pending?: boolean }): ReactElement {
  const { ref, seen } = useSeenOnce<HTMLDivElement>()
  return (
    <div
      ref={ref}
      data-seen={String(seen)}
      data-pending={pending && !seen ? "unseen" : undefined}
    />
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("useSeenOnce", () => {
  it("交差するまで false で、交差したら true になり観測をやめる", () => {
    const intersection = stubIntersectionObserver(false)
    const view = render(<Probe />)
    expect(view.container.firstElementChild?.getAttribute("data-seen")).toBe("false")

    act(() => {
      intersection.intersect()
    })

    expect(view.container.firstElementChild?.getAttribute("data-seen")).toBe("true")
    expect(intersection.instances[0]?.disconnect).toHaveBeenCalled()
  })

  it("転がる箱の中にあれば、その箱を根にして余白を付ける（無ければビューポート）", () => {
    const intersection = stubIntersectionObserver(false)
    const inBox = render(
      <div data-box="yes" style={{ overflowY: "auto" }}>
        <Probe />
      </div>,
    )
    expect(intersection.instances[0]?.options.root).toBe(
      inBox.container.querySelector("[data-box]"),
    )
    expect(intersection.instances[0]?.options.rootMargin).toBe("200px")
    inBox.unmount()

    render(<Probe />)
    expect(intersection.instances[1]?.options.root).toBeUndefined()
  })

  it("revealUnseen は、交差しなくても描画待ちの要素を見えたことにする", () => {
    stubIntersectionObserver(false)
    const view = render(<Probe pending />)

    act(() => {
      revealUnseen(view.container)
    })

    expect(view.container.firstElementChild?.getAttribute("data-seen")).toBe("true")
  })

  it("revealUnseen は、描画待ちの印が無い要素と、根の外の要素には効かない", () => {
    stubIntersectionObserver(false)
    const plain = render(<Probe />)
    const outside = render(<Probe pending />)

    act(() => {
      revealUnseen(plain.container)
    })

    expect(plain.container.firstElementChild?.getAttribute("data-seen")).toBe("false")
    expect(outside.container.firstElementChild?.getAttribute("data-seen")).toBe("false")
  })

  it("アンマウントで観測をやめる", () => {
    const intersection = stubIntersectionObserver(false)
    const view = render(<Probe />)
    view.unmount()

    expect(intersection.instances[0]?.disconnect).toHaveBeenCalled()
  })
})
