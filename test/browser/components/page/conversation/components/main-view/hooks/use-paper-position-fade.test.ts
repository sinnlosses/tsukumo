import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest"

import type { PaperStage } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import { usePaperPosition } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/hooks/use-paper-position.ts"
import { travelToTurn } from "../../../../../../../../src/browser/components/page/conversation/stores/turn-travel.ts"
import {
  createPaperScroller,
  paperRow,
  type PaperScroller,
} from "../../../../../../../fixture/paper-scroller.ts"
import { turnItems } from "../../../../../../../fixture/turn-stream-item.ts"
import { putGearPreferences } from "../../../../../../session-store.ts"

let paper: PaperScroller

beforeEach(() => {
  paper = createPaperScroller(400)
})

afterEach(() => {
  paper.remove()
  window.location.hash = ""
})

type Shown = { readonly stage: PaperStage; readonly turnId: number }

type Fade = { readonly finished: Promise<unknown>; readonly transitionProperty: string }

type View = {
  readonly show: (shown: Shown) => void
  readonly onLeft: Mock<() => void>
  /** 中身の器が、消えている途中か。 */
  readonly isLeaving: () => boolean
}

/** 中身の器に高さ `height` の行を1つ置き、作業中のやり取り 1 として開く。`fades` は器で動いている遷移。 */
function open(height: number, fades: readonly Fade[], initial: PaperStage = "following"): View {
  const frame = document.createElement("div")
  frame.setAttribute("data-main-view-content", "work")
  Object.defineProperty(frame, "getAnimations", { value: () => fades })
  frame.append(paperRow(height, { "data-reading-row": "1/say:0" }))
  paper.root.append(frame)
  const rootRef = { current: paper.root }
  const onLeft = vi.fn<() => void>()
  const view = renderHook(
    ({ stage, turnId }: Shown) =>
      usePaperPosition(rootRef, { stage, items: turnItems([0, turnId]) }, 1, onLeft),
    { initialProps: { stage: initial, turnId: 1 } },
  )
  return {
    show: view.rerender,
    onLeft,
    isLeaving: () => frame.hasAttribute("data-paper-leaving"),
  }
}

/** 終わりを外から決める不透明度の遷移。 */
function pendingFade(): Fade & { readonly settle: (how: "finish" | "cancel") => Promise<void> } {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>()
  return {
    finished: promise,
    transitionProperty: "opacity",
    settle: async (how) => {
      if (how === "finish") {
        resolve(undefined)
      } else {
        reject(new DOMException("架空の取り消し", "AbortError"))
      }
      await flush()
    },
  }
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

const LEAVING = { stage: "leaving", turnId: 1 } as const satisfies Shown
const CLOSED = { stage: "resting", turnId: 1 } as const satisfies Shown

describe("完了したときのフェード", () => {
  it.each(["finish", "cancel"] as const)(
    "末尾を見ていたら、消え終わるまで位置を動かさず、確定版と同時に頭へ移して現す（%s）",
    async (how) => {
      const fade = pendingFade()
      const view = open(1000, [fade])

      view.show(LEAVING)
      await flush()
      expect(view.isLeaving()).toBe(true)
      expect(view.onLeft).not.toHaveBeenCalled()
      expect(paper.scroller.scrollTop).toBe(600)

      await fade.settle(how)
      expect(view.onLeft).toHaveBeenCalledOnce()
      expect(paper.scroller.scrollTop).toBe(600)

      view.show(CLOSED)
      expect(view.isLeaving()).toBe(false)
      expect(paper.scroller.scrollTop).toBe(0)
    },
  )

  it("器のほかの動きは待たず、不透明度の遷移が始まらなければその場で替える", async () => {
    const view = open(1000, [{ ...pendingFade(), transitionProperty: "color" }])

    view.show(LEAVING)
    await flush()

    expect(view.onLeft).toHaveBeenCalledOnce()
  })

  it("消えているあいだに上へスクロールしても、頭へ移す", async () => {
    const fade = pendingFade()
    const view = open(1000, [fade])
    view.show(LEAVING)

    act(() => {
      paper.userScrollTo(200)
    })
    await fade.settle("finish")
    view.show(CLOSED)

    expect(paper.scroller.scrollTop).toBe(0)
  })

  it("消えているあいだにページが隠れたら、すぐ替える", () => {
    const view = open(1000, [pendingFade()])
    view.show(LEAVING)

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })

    expect(view.onLeft).toHaveBeenCalledOnce()
  })

  it("消えているあいだに次のやり取りが始まったら、すぐ表し、終わった遷移では何もしない", async () => {
    const fade = pendingFade()
    const view = open(1000, [fade])
    view.show(LEAVING)

    view.show({ stage: "following", turnId: 2 })
    expect(view.isLeaving()).toBe(false)
    expect(paper.scroller.scrollTop).toBe(600)

    await fade.settle("finish")
    expect(view.onLeft).not.toHaveBeenCalled()
  })

  it("消えているあいだにやり取りを選んだら、待たずに替える", () => {
    const view = open(1000, [pendingFade()])
    view.show(LEAVING)

    act(() => {
      travelToTurn(0, { folded: "open", focus: "stay" })
    })
    expect(view.onLeft).toHaveBeenCalledOnce()

    view.show(CLOSED)
    expect(view.isLeaving()).toBe(false)
  })

  it("描き始めた時点で閉じていたら、すぐ替えて頭を見せる", () => {
    const view = open(1000, [pendingFade()], "leaving")
    expect(view.onLeft).toHaveBeenCalledOnce()

    view.show(CLOSED)
    expect(paper.scroller.scrollTop).toBe(0)
  })
})

describe("フェードを付けない完了", () => {
  it("中身が面に収まっていて位置が動かないとき", () => {
    const view = open(300, [pendingFade()])

    view.show(LEAVING)

    expect(view.isLeaving()).toBe(false)
    expect(view.onLeft).toHaveBeenCalledOnce()
  })

  it("上へ送って読んでいるとき", () => {
    const view = open(1000, [pendingFade()])
    act(() => {
      paper.userScrollTo(200)
    })

    view.show(LEAVING)
    expect(view.isLeaving()).toBe(false)
    expect(view.onLeft).toHaveBeenCalledOnce()

    view.show(CLOSED)
    expect(paper.scroller.scrollTop).toBe(200)
  })

  it.each([
    [
      "動きを減らす設定のとき",
      () => {
        putGearPreferences({ motionPreference: "reduce" })
      },
    ],
    [
      "ページが隠れているとき",
      () => {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true)
      },
    ],
  ])("%s", (_scene, reduceMotion) => {
    reduceMotion()
    const view = open(1000, [pendingFade()])

    view.show(LEAVING)
    expect(view.isLeaving()).toBe(false)
    expect(view.onLeft).toHaveBeenCalledOnce()

    view.show(CLOSED)
    expect(paper.scroller.scrollTop).toBe(0)
  })
})
