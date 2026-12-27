import { act, render } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useSeenOnce } from "../../../../src/browser/features/report/hooks/use-seen-once.ts"
import { revealFiguresForExport } from "../../../../src/browser/features/report/report-export-reveal.ts"
import { stubIntersectionObserver } from "../../../fixture/intersection.ts"

/** mermaid-block と同じ印（未描画は data-pending、描けたら data-processed、失敗は pre が消える）を出す代役。 */
function Figure({ fail = false }: { readonly fail?: boolean }): ReactElement | null {
  const { ref, seen } = useSeenOnce<HTMLPreElement>()
  const ready = seen
  const settled = ready && !fail
  if (ready && fail) {
    return <div data-broken="true" />
  }
  return (
    <pre
      ref={ref}
      className="mermaid-figure"
      data-pending={seen ? undefined : "unseen"}
      data-processed={settled ? "true" : undefined}
    />
  )
}

/** 「見えた」の更新を act で流してから、描画の完了を待つ。 */
async function revealWithin(root: Element): Promise<void> {
  let waiting: Promise<void> = Promise.resolve()
  act(() => {
    waiting = revealFiguresForExport(root)
  })
  await waiting
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("revealFiguresForExport", () => {
  it("未描画の図が描かれるまで返らない", async () => {
    stubIntersectionObserver(false)
    const view = render(<Figure />)
    await revealWithin(view.container)
    expect(view.container.querySelector("pre")?.getAttribute("data-processed")).toBe("true")
  })

  it("上限を過ぎたら描かれていなくても返る", async () => {
    vi.useFakeTimers()
    stubIntersectionObserver(false)
    const view = render(<div data-box="yes" />)
    const pre = document.createElement("pre")
    pre.className = "mermaid-figure"
    pre.setAttribute("data-pending", "unseen")
    view.container.append(pre)
    let done = false
    const waiting = revealFiguresForExport(view.container, 1000).then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await waiting
    expect(done).toBe(true)
  })

  it("失敗の表示に替わっても返る", async () => {
    stubIntersectionObserver(false)
    const view = render(<Figure fail />)
    await revealWithin(view.container)
    expect(view.container.querySelector("[data-broken]")).not.toBeNull()
  })

  it("未描画の図が無ければすぐ返る", async () => {
    vi.useFakeTimers()
    const view = render(<div />)
    await expect(revealFiguresForExport(view.container, 1000)).resolves.toBeUndefined()
  })
})
