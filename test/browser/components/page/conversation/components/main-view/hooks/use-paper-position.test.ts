import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { PaperStage } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import type { TailReturn } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/tail-return.ts"
import { usePaperPosition } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/hooks/use-paper-position.ts"
import {
  createPaperScroller,
  paperRow,
  type PaperScroller,
} from "../../../../../../../fixture/paper-scroller.ts"
import { putGearPreferences } from "../../../../../../session-store.ts"

const PORT = 400

const frames = new Map<number, FrameRequestCallback>()
let paper: PaperScroller
let resized: ((target: Element) => void) | undefined

beforeEach(() => {
  resized = undefined
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: (entries: readonly { readonly target: Element }[]) => void) {
        resized = (target) => {
          callback([{ target }])
        }
      }
      observe(): void {}
      disconnect(): void {}
    },
  )
  frames.clear()
  let lastFrame = 0
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    lastFrame += 1
    frames.set(lastFrame, callback)
    return lastFrame
  })
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => {
    frames.delete(frame)
  })
  paper = createPaperScroller(PORT)
})

afterEach(() => {
  paper.remove()
  vi.unstubAllGlobals()
})

type Shown = { readonly stage: PaperStage; readonly turnId: number; readonly count: number }

type View = {
  /** 中身を書き換えてから、その場面で描き直す。 */
  readonly show: (change: Partial<Shown>, mutate?: () => void) => void
  /** 完了させ、確定版の中身に書き換えて描く。中身の器が無いのでフェードはしない。 */
  readonly close: (mutate?: () => void) => void
  readonly tail: () => TailReturn
  readonly returnToTail: () => void
}

/** 高さ 300 の行を3つ積んだやり取りを、作業中として開く（末尾は 500）。 */
function open(initial: Partial<Shown> = {}): View {
  for (const index of [0, 1, 2]) {
    paper.root.append(paperRow(300, { "data-reading-row": `say:${String(index)}` }))
  }
  let shown: Shown = { stage: "following", turnId: 1, count: 3, ...initial }
  const rootRef = { current: paper.root }
  const onLeft = vi.fn<() => void>()
  const view = renderHook(
    (props: Shown) =>
      usePaperPosition(rootRef, { stage: props.stage, turnId: props.turnId }, props.count, onLeft),
    { initialProps: shown },
  )
  const show = (change: Partial<Shown>, mutate?: () => void): void => {
    mutate?.()
    shown = { ...shown, ...change }
    view.rerender(shown)
  }
  return {
    show,
    close: (mutate) => {
      show({ stage: "leaving" })
      expect(onLeft).toHaveBeenCalledOnce()
      show({ stage: "resting" }, mutate)
    },
    tail: () => view.result.current.tail,
    returnToTail: () => {
      act(() => {
        view.result.current.onReturn()
      })
    },
  }
}

function row(mark: string): Element {
  const found = paper.root.querySelector(`[data-reading-row="${mark}"]`)
  if (found === null) {
    throw new Error(`行 ${mark} が無い`)
  }
  return found
}

function reportOf(toolUseId: string, sectionHeights: readonly number[]): HTMLElement {
  const report = document.createElement("section")
  report.setAttribute("data-reading-report", toolUseId)
  report.append(
    ...sectionHeights.map((height, index) =>
      paperRow(height, { "data-report-region": "section", "data-report-section": String(index) }),
    ),
  )
  return report
}

function regionsOf(report: Element): readonly Element[] {
  return [...report.querySelectorAll("[data-report-region]")]
}

function topOfRegion(region?: Element): number {
  if (region === undefined) {
    throw new Error("節が無い")
  }
  return paper.topOf(region)
}

function finishGlide(): void {
  act(() => {
    paper.glideStep(5000)
  })
}

function append(height: number): () => void {
  return () => {
    paper.root.append(paperRow(height))
  }
}

function userScrollTo(top: number): void {
  act(() => {
    paper.userScrollTo(top)
  })
}

function runFrames(count: number): void {
  act(() => {
    for (let index = 0; index < count; index += 1) {
      const waiting = [...frames.values()]
      frames.clear()
      for (const callback of waiting) {
        callback(0)
      }
    }
  })
}

function wheel(deltaY: number): void {
  act(() => {
    paper.root.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true }))
  })
}

describe("書いているあいだの追従", () => {
  it("開いたときは瞬時に末尾を見せ、中身が増えたら滑らかに末尾へ送る", () => {
    const view = open()
    expect(paper.scroller.scrollTop).toBe(500)

    view.show({ count: 4 }, append(200))

    expect(paper.scroller.scrollTop).toBe(500)
    expect(paper.glideTarget()).toBe(700)
  })

  it("動いている最中に次が届いたら、下端から離れていても行き先を新しい末尾へ替える", () => {
    const view = open()
    view.show({ count: 4 }, append(600))
    act(() => {
      paper.glideStep(50)
    })

    view.show({ count: 5 }, append(200))

    expect(paper.glideTarget()).toBe(1300)
    expect(view.tail()).toEqual({ kind: "none" })
  })

  it("追従の最中にホイールを上へ回すと止まり、上へ動いたら次に増えても動かない", () => {
    const view = open()
    view.show({ count: 4 }, append(600))
    act(() => {
      paper.glideStep(50)
    })

    wheel(-100)
    expect(paper.glideTarget()).toBeUndefined()
    userScrollTo(450)
    view.show({ count: 5 }, append(200))

    expect(paper.scroller.scrollTop).toBe(450)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("止めたあとに上へ動かなければ、次に増えたとき追従に戻る", () => {
    const view = open()
    view.show({ count: 4 }, append(600))
    wheel(-100)

    // 操作が位置を動かし始めるまでは、増えても追従しない。
    view.show({ count: 5 }, append(200))
    expect(paper.glideTarget()).toBeUndefined()

    runFrames(20)
    expect(paper.glideTarget()).toBe(1300)
  })

  it("上へ送るキーと、指を下へ動かすタッチでも追従を止める", () => {
    const view = open()
    const press = (): void => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true }))
    }
    const swipe = (): void => {
      for (const [type, clientY] of [
        ["touchstart", 100],
        ["touchmove", 140],
      ] as const) {
        const event = new Event(type, { bubbles: true })
        Object.defineProperty(event, "touches", { value: [{ clientY }] })
        paper.root.dispatchEvent(event)
      }
    }
    for (const [index, stop] of [press, swipe].entries()) {
      view.show({ count: 4 + index }, append(600))
      expect(paper.glideTarget()).toBeDefined()
      act(stop)
      expect(paper.glideTarget()).toBeUndefined()
      runFrames(20)
    }
  })

  it("止める操作が届く前に位置が動いていても、上への送りとして数える", () => {
    const view = open()
    view.show({ count: 4 }, append(600))
    act(() => {
      paper.glideStep(300)
      paper.scroller.scrollBy({ top: -100, behavior: "instant" })
    })
    wheel(-100)

    view.show({ count: 5 }, append(200))
    runFrames(20)

    expect(paper.scroller.scrollTop).toBe(700)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("差し替えの途中で面が縮んで位置が切り詰められたら、戻してから追従する", () => {
    const view = open()

    view.show({ count: 4 }, () => {
      const last = paper.root.lastElementChild
      last?.remove()
      expect(paper.scroller.scrollTop).toBe(200)
      paper.root.append(paperRow(400))
    })

    expect(paper.scroller.scrollTop).toBe(500)
    expect(paper.glideTarget()).toBe(600)
    expect(view.tail()).toEqual({ kind: "none" })
  })

  it("面の高さが変わったら瞬時に末尾へ寄せ、滑らかな追従の最中なら行き先だけを替える", () => {
    const view = open()
    paper.setPort(300)
    act(() => resized?.(paper.scroller))
    expect(paper.scroller.scrollTop).toBe(600)

    view.show({ count: 4 }, append(200))
    paper.setPort(200)
    act(() => resized?.(paper.scroller))

    expect(paper.scroller.scrollTop).toBe(600)
    expect(paper.glideTarget()).toBe(900)
  })

  it("動きを減らす設定では、増えたぶんも瞬時に末尾へ寄せる", () => {
    const view = open()
    putGearPreferences({ motionPreference: "reduce" })

    view.show({ count: 4 }, append(200))

    expect(paper.scroller.scrollTop).toBe(700)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("末尾を見ているあいだ、根の大きさだけが変わっても動かさない", () => {
    open()
    row("say:0").setAttribute("data-height", "500")

    act(() => resized?.(paper.root))

    expect(paper.scroller.scrollTop).toBe(500)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("中身が縮んで位置が切り詰められても、上へ送ったとはみなさない", () => {
    const view = open()
    view.show({}, () => {
      row("say:2").setAttribute("data-height", "100")
    })
    act(() => resized?.(paper.scroller))
    userScrollTo(300)

    view.show({ count: 4 }, append(500))

    expect(paper.glideTarget()).toBe(800)
  })

  it("答え待ちのあいだは追従を起こさず、答えたら追従に戻る", () => {
    const view = open()
    view.show({ stage: "asking", count: 4 }, append(300))
    expect(paper.scroller.scrollTop).toBe(500)
    expect(paper.glideTarget()).toBeUndefined()

    view.show({ stage: "following", count: 5 }, append(100))

    expect(paper.glideTarget()).toBe(900)
  })
})

describe("上へ送って読んでいるあいだ", () => {
  it("上に行が増えても、遅れて伸びても、読んでいる行の画面上の位置を保つ", () => {
    const view = open()
    userScrollTo(200)
    expect(paper.topOf(row("say:1"))).toBe(100)

    const above = paperRow(65)
    view.show({ count: 4 }, () => {
      paper.root.prepend(above)
    })
    expect(paper.topOf(row("say:1"))).toBe(100)

    above.setAttribute("data-height", "105")
    act(() => resized?.(paper.root))
    expect(paper.topOf(row("say:1"))).toBe(100)
  })

  it("上端の隠れた行を読んでいるとき、その次に行が増えても動かさない", () => {
    const view = open()
    userScrollTo(200)

    view.show({ count: 4 }, () => {
      row("say:0").after(paperRow(65))
    })

    expect(paper.topOf(row("say:0"))).toBe(-200)
  })

  it("書きかけの節の先頭に図が入って番号がずれても、読んでいた節を追い、確定版でも同じ節を出す", () => {
    const view = open()
    const draft = reportOf("report-1", [500, 500, 500])
    view.show({ count: 4 }, () => {
      paper.root.append(draft)
    })
    finishGlide()
    userScrollTo(900)
    const reading = regionsOf(draft)[0]
    expect(topOfRegion(reading)).toBe(0)

    view.show({ count: 5 }, () => {
      draft.prepend(paperRow(200, { "data-report-region": "section" }))
      for (const [index, region] of regionsOf(draft).entries()) {
        region.setAttribute("data-report-section", String(index))
      }
    })
    expect(topOfRegion(reading)).toBe(0)

    const final = reportOf("report-1", [200, 500, 500, 500])
    view.close(() => {
      draft.replaceWith(final)
    })
    expect(topOfRegion(regionsOf(final)[1])).toBe(0)
  })

  it("読んでいた節の要素が別のレポートに使い回されたら、印で引き直す", () => {
    const view = open()
    const interim = reportOf("report-1", [500, 500])
    view.show({ count: 4 }, () => {
      paper.root.append(interim)
    })
    finishGlide()
    userScrollTo(900)

    const folded = reportOf("report-1", [500, 500])
    view.show({ count: 5 }, () => {
      interim.setAttribute("data-reading-report", "report-2")
      interim.before(paperRow(40), folded)
    })

    expect(topOfRegion(regionsOf(folded)[0])).toBe(0)
  })

  it("動きを減らす設定でも位置を保つ", () => {
    const view = open()
    putGearPreferences({ motionPreference: "reduce" })
    userScrollTo(200)

    view.show({ count: 4 }, () => {
      paper.root.prepend(paperRow(65))
    })

    expect(paper.topOf(row("say:1"))).toBe(100)
  })

  it("利用者が畳みを閉じて目印が隠れたら、動かさずに目印を選び直す", () => {
    const view = open()
    const details = document.createElement("details")
    details.open = true
    details.append(paperRow(300, { "data-reading-row": "body:0" }))
    view.show({ count: 4 }, () => {
      row("say:0").after(details)
    })
    userScrollTo(250)
    expect(paper.topOf(row("body:0"))).toBe(50)

    details.open = false
    act(() => resized?.(paper.root))
    expect(paper.scroller.scrollTop).toBe(250)

    view.show({ count: 5 }, () => {
      paper.root.prepend(paperRow(65))
    })
    expect(paper.topOf(row("say:1"))).toBe(50)
  })

  it("離れてから増えた行を数え、「末尾へ」で滑らかに戻ったら追従に戻る", () => {
    const view = open()
    userScrollTo(200)
    view.show({ count: 5 }, append(200))
    expect(view.tail()).toEqual({ kind: "away", unseen: 2 })

    view.returnToTail()
    expect(view.tail()).toEqual({ kind: "none" })
    expect(paper.glideTarget()).toBe(700)

    // 慣性で続く転がりに打ち消されて、途中で止まった。
    wheel(-10)
    userScrollTo(300)
    act(() => {
      document.dispatchEvent(new Event("scrollend"))
    })
    expect(paper.scroller.scrollTop).toBe(700)
    expect(view.tail()).toEqual({ kind: "none" })
  })
})

describe("完了したとき", () => {
  it("末尾を見ていたら頭へ移し、続きのターンで中身が増えても動かさない", () => {
    const view = open()

    view.close()
    expect(paper.scroller.scrollTop).toBe(0)

    view.show({ count: 4 }, append(300))
    expect(paper.scroller.scrollTop).toBe(0)
  })

  it("書きかけを読んでいたら、確定版の同じ節を同じ位置に出す", () => {
    const view = open()
    const draft = reportOf("report-1", [500, 500])
    view.show({ count: 4 }, () => {
      paper.root.append(draft)
    })
    finishGlide()
    userScrollTo(1300)
    expect(topOfRegion(regionsOf(draft)[1])).toBe(100)

    // 確定版は「HTML で保存」の行のぶんだけ頭が高い。
    const final = reportOf("report-1", [500, 500])
    view.close(() => {
      final.prepend(paperRow(37))
      draft.replaceWith(final)
    })

    expect(topOfRegion(regionsOf(final)[1])).toBe(100)
  })

  it("確定版の節が器より遅れて描かれても、描かれたところで同じ位置に出す", async () => {
    const view = open()
    const draft = reportOf("report-1", [500, 500])
    view.show({ count: 4 }, () => {
      paper.root.append(draft)
    })
    finishGlide()
    userScrollTo(1300)

    const regions = regionsOf(draft)
    view.close(() => {
      draft.replaceChildren()
      expect(paper.scroller.scrollTop).toBe(500)
    })
    await act(async () => {
      draft.append(paperRow(37), ...regions)
      await Promise.resolve()
    })

    expect(topOfRegion(regions[1])).toBe(100)
  })

  it("畳まれた行を読んでいたら畳みを開いて同じ位置に出し、次の操作まで高さの変化に合わせ直す", () => {
    const view = open()
    userScrollTo(200)
    const fold = document.createElement("details")
    view.close(() => {
      fold.append(...paper.root.children)
      paper.root.append(paperRow(40), fold, paperRow(900))
    })
    expect(fold.open).toBe(true)
    expect(paper.topOf(row("say:1"))).toBe(100)
    act(paper.deliverScroll)

    paper.root.prepend(paperRow(50))
    act(() => resized?.(paper.root))
    expect(paper.topOf(row("say:1"))).toBe(100)

    userScrollTo(500)
    paper.root.prepend(paperRow(50))
    act(() => resized?.(paper.root))
    expect(paper.scroller.scrollTop).toBe(500)
  })

  it("目印が見つからなければ頭へ移す", () => {
    const view = open()
    userScrollTo(200)

    view.close(() => {
      paper.root.replaceChildren(paperRow(2000))
    })

    expect(paper.scroller.scrollTop).toBe(0)
  })
})

describe("過去のやり取り", () => {
  it("過去のやり取りへ替わったら動かさず、中身が増えても動かさない", () => {
    const view = open()
    userScrollTo(200)

    view.show({ stage: "resting", turnId: 0 })
    view.show({ count: 4 }, () => {
      paper.root.prepend(paperRow(65))
    })

    expect(paper.scroller.scrollTop).toBe(200)
    expect(view.tail()).toEqual({ kind: "none" })
  })

  it("上を読んだまま次の依頼を送ったら、瞬時に新しいやり取りの末尾を見せる", () => {
    const view = open()
    userScrollTo(200)

    view.show({ turnId: 2, count: 4 }, append(100))

    expect(paper.scroller.scrollTop).toBe(600)
    expect(view.tail()).toEqual({ kind: "none" })
  })
})
