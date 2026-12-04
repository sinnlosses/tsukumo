import { cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useStickToBottom } from "../../../../../../../src/browser/components/page/conversation/components/hooks/use-stick-to-bottom.ts"

/**
 * ログ（`ChatLog`）を描かずに、下端へ寄せる規則だけを測る
 * （docs/architecture.md「機能の中を分ける」）。フックは入れ物の要素が要るので、ref を付けるだけの
 * 入れ物を置く。DOM の実装はレイアウトをしないので、高さとスクロール位置は手で与える。
 */

afterEach(() => {
  cleanup()
})

function Log(props: { readonly count: number; readonly generation?: number }): ReactElement {
  const logRef = useStickToBottom(props.count, { generation: props.generation })
  return <div ref={logRef} data-testid="log" />
}

/** 高さ `scrollHeight`・見えている高さ `clientHeight` の入れ物にする（位置は `scrollTop`）。 */
function giveSize(log: HTMLElement, scrollHeight: number, clientHeight: number): void {
  Object.defineProperty(log, "scrollHeight", { configurable: true, value: scrollHeight })
  Object.defineProperty(log, "clientHeight", { configurable: true, value: clientHeight })
}

function renderLog(count: number): {
  readonly log: HTMLElement
  readonly rerender: (count: number) => void
  readonly unmount: () => void
} {
  const view = render(<Log count={count} />)
  const log = view.getByTestId("log")
  return {
    log,
    rerender: (next) => {
      view.rerender(<Log count={next} />)
    },
    unmount: view.unmount,
  }
}

describe("useStickToBottom", () => {
  it("下端付近を読んでいたら、件数が増えたときに最新へ寄せる", () => {
    const { log, rerender } = renderLog(1)
    giveSize(log, 1000, 400)

    rerender(2)

    expect(log.scrollTop).toBe(1000)
  })

  it("読み返している最中（下端から離れている）なら、件数が増えても動かさない", () => {
    const { log, rerender } = renderLog(1)
    giveSize(log, 1000, 400)
    log.scrollTop = 100
    fireEvent.scroll(log)

    rerender(2)

    expect(log.scrollTop).toBe(100)
  })

  it("件数が変わらなくても、子要素が増えたら（下端付近なら）最新へ寄せる", async () => {
    const { log } = renderLog(1)
    giveSize(log, 1000, 400)

    log.append(document.createElement("p"))

    await waitFor(() => {
      expect(log.scrollTop).toBe(1000)
    })
  })

  it("遡っている最中でも、世代が替わったら最新へ寄せ直す", () => {
    const view = render(<Log count={3} generation={1} />)
    const log = view.getByTestId("log")
    giveSize(log, 1000, 400)
    log.scrollTop = 100
    fireEvent.scroll(log)

    view.rerender(<Log count={3} generation={2} />)

    expect(log.scrollTop).toBe(1000)
  })

  it("外れたあとは、スクロールの購読が残らない", () => {
    const { log, unmount } = renderLog(1)
    const remove = vi.spyOn(log, "removeEventListener")

    unmount()

    expect(remove).toHaveBeenCalledWith("scroll", expect.any(Function))
  })

  it("下端から少しだけ（120px 以内）離れているのは下端付近とみなす", () => {
    const { log, rerender } = renderLog(1)
    giveSize(log, 1000, 400)
    log.scrollTop = 480
    fireEvent.scroll(log)

    rerender(2)

    expect(log.scrollTop).toBe(1000)
  })

  it("はみ出しが 120px より小さくても、一番上へ戻して読んでいるなら件数が増えても動かさない", () => {
    const { log, rerender } = renderLog(1)
    giveSize(log, 490, 400)
    log.scrollTop = 0
    fireEvent.scroll(log)

    rerender(2)

    expect(log.scrollTop).toBe(0)
  })

  it("はみ出しが 120px より小さいとき、一番上から末尾へ戻れば件数が増えたときに最新へ寄せる", () => {
    const { log, rerender } = renderLog(1)
    giveSize(log, 490, 400)
    log.scrollTop = 0
    fireEvent.scroll(log)
    log.scrollTop = 90
    fireEvent.scroll(log)

    rerender(2)

    expect(log.scrollTop).toBe(490)
  })
})
