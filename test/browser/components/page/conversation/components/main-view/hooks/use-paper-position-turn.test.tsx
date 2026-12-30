import { act, render } from "@testing-library/react"
import { Activity, type ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { PaperStage } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import type { TurnForm } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-stream.ts"
import {
  type PaperPosition,
  usePaperPosition,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/hooks/use-paper-position.ts"
import { useFoldedTurns } from "../../../../../../../../src/browser/components/page/conversation/stores/folded-turn.ts"
import { useOpenedTurns } from "../../../../../../../../src/browser/components/page/conversation/stores/opened-turn.ts"
import { useReadingTurnStore } from "../../../../../../../../src/browser/components/page/conversation/stores/reading-turn.ts"
import {
  travelToNewest,
  travelToTurn,
  useTurnTravel,
} from "../../../../../../../../src/browser/components/page/conversation/stores/turn-travel.ts"
import {
  createPaperScroller,
  paperRow,
  type PaperScroller,
} from "../../../../../../../fixture/paper-scroller.ts"
import { turnItems } from "../../../../../../../fixture/turn-stream-item.ts"

const PORT = 400

let paper: PaperScroller
let unsubscribes: (() => void)[] = []
let grown = 1

beforeEach(() => {
  paper = createPaperScroller(PORT)
  grown = 1
})

afterEach(() => {
  for (const unsubscribe of unsubscribes) {
    unsubscribe()
  }
  unsubscribes = []
  useReadingTurnStore.setState(useReadingTurnStore.getInitialState(), true)
  paper.remove()
  window.location.hash = ""
})

type Scene = {
  readonly stage: PaperStage
  readonly forms: Readonly<Record<number, TurnForm>>
  readonly count: number
  readonly hidden: boolean
}

type View = {
  readonly show: (change: Partial<Scene>, mutate?: () => void) => void
  readonly position: () => PaperPosition
}

/** 行の高さを `heights` に並べたやり取りの要素を、読む面の末尾へ足す。先頭の行が依頼。 */
function addTurn(id: number, heights: readonly number[]): HTMLElement {
  const element = document.createElement("div")
  element.setAttribute("data-turn", String(id))
  element.setAttribute("data-turn-form", "full")
  const rows = heights.map((height, index) =>
    paperRow(height, {
      "data-reading-row":
        index === 0 ? `${String(id)}/request` : `${String(id)}/say:${String(index)}`,
    }),
  )
  const body = document.createElement("div")
  body.append(...rows)
  element.append(body)
  paper.root.append(element)
  return element
}

/** 全文のやり取りを、高さ `height` のカードに畳む。 */
function fold(element: Element, height: number): void {
  const id = element.getAttribute("data-turn") ?? ""
  element.setAttribute("data-turn-form", "folded")
  const card = paperRow(height, { "data-reading-row": `${id}/request` })
  card.append(document.createElement("button"))
  element.replaceChildren(card)
}

/** 足してあるやり取りを並びとして開く。番号は 0 からの連番。 */
function open(stage: PaperStage): View {
  let scene: Scene = { stage, forms: {}, count: 1, hidden: false }
  let latest: PaperPosition | undefined = undefined
  const rootRef = { current: paper.root }
  const onLeft = (): void => {}
  function Probe(props: Scene): ReactElement {
    const ids = [...paper.root.querySelectorAll("[data-turn]")].map((element) =>
      Number(element.getAttribute("data-turn")),
    )
    latest = usePaperPosition(
      rootRef,
      { stage: props.stage, items: turnItems(ids, props.forms) },
      props.count,
      onLeft,
    )
    return <></>
  }
  const page = (): ReactElement => (
    <Activity mode={scene.hidden ? "hidden" : "visible"}>
      <Probe {...scene} />
    </Activity>
  )
  const view = render(page())
  return {
    show: (change, mutate) => {
      mutate?.()
      scene = { ...scene, ...change }
      view.rerender(page())
    },
    position: () => {
      if (latest === undefined) {
        throw new Error("まだ描いていない")
      }
      return latest
    },
  }
}

function userScrollTo(top: number): void {
  act(() => {
    paper.userScrollTo(top)
  })
}

/** この画面から依頼を送った。 */
function send(): void {
  act(() => {
    useTurnTravel.setState({ travel: { kind: "sent" } })
  })
}

describe("やり取りが始まったとき", () => {
  it("この画面から送ったら、上を読んでいても瞬時に末尾へ移り、選んでいたやり取りから離れる", () => {
    addTurn(0, [300, 1000])
    const view = open("resting")
    act(() => {
      travelToTurn(0, { folded: "open", focus: "stay" })
    })
    window.location.hash = "#?turn=0"
    userScrollTo(100)

    send()
    view.show({ stage: "following", count: 2 }, () => addTurn(1, [50, 50]))

    expect(paper.scroller.scrollTop).toBe(1000)
    expect(paper.glideTarget()).toBeUndefined()
    expect(view.position().tail).toEqual({ kind: "none" })
    expect(window.location.hash).not.toContain("turn=")
    expect(useTurnTravel.getState().travel).toEqual({ kind: "none" })
  })

  it("ほかから始まったら、下端を見ていれば滑らかに追従し、上を読んでいれば動かさない", () => {
    addTurn(0, [100, 600])
    const view = open("following")
    view.show({ count: 2 }, () => addTurn(1, [100]))
    expect(paper.glideTarget()).toBe(400)
    act(() => {
      paper.glideStep(1000)
    })

    userScrollTo(150)
    view.show({ count: 3 }, () => addTurn(2, [500]))

    expect(paper.scroller.scrollTop).toBe(150)
    expect(view.position().tail).toEqual({ kind: "away", unseen: 1 })
  })

  it("長いレポートの頭を読んでいる利用者は、続きのターンが始まっても動かさない", () => {
    addTurn(0, [300])
    addTurn(1, [100, 2000])
    const view = open("resting")
    expect(paper.scroller.scrollTop).toBe(300)

    view.show({ stage: "following", count: 2 }, () => {
      paper.root.lastElementChild?.append(paperRow(100))
    })

    expect(paper.scroller.scrollTop).toBe(300)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("短いレポートの下端を見ている利用者は、続きのターンに追従する", () => {
    addTurn(0, [300])
    addTurn(1, [100, 300])
    const view = open("resting")

    view.show({ stage: "following", count: 2 }, () => {
      paper.root.lastElementChild?.append(paperRow(200))
    })

    expect(paper.glideTarget()).toBe(500)
  })
})

describe("閉じたやり取りを開いたとき", () => {
  it("最新の依頼の上端から見せ、上へ送ると最新へ移る口を出す", () => {
    addTurn(0, [300, 500])
    addTurn(1, [100, 2000])
    const view = open("resting")

    expect(paper.scroller.scrollTop).toBe(800)
    expect(view.position()).toMatchObject({ tail: { kind: "none" }, readingPast: false })

    userScrollTo(700)
    expect(view.position()).toMatchObject({ tail: { kind: "newest" }, readingPast: true })

    act(travelToNewest)
    expect(paper.scroller.scrollTop).toBe(800)
    expect(view.position().tail).toEqual({ kind: "none" })
  })

  it("位置の丸めで依頼の上端が 1px に満たないだけ下に残っても、最新へ移る口を出さない", () => {
    addTurn(0, [300, 500.7])
    addTurn(1, [100, 2000])
    const view = open("resting")

    userScrollTo(800)
    expect(view.position()).toMatchObject({ tail: { kind: "none" }, readingPast: false })

    userScrollTo(799)
    expect(view.position()).toMatchObject({ tail: { kind: "newest" }, readingPast: true })
  })
})

describe("選んで移る", () => {
  it("選んだ依頼の上端へ瞬時に移り、書いているあいだでも追従しない", () => {
    addTurn(0, [300, 500])
    addTurn(1, [100, 900])
    const view = open("following")

    act(() => {
      travelToTurn(0, { folded: "open", focus: "stay" })
    })
    expect(paper.scroller.scrollTop).toBe(0)

    view.show({ count: 2 }, () => paper.root.lastElementChild?.append(paperRow(100)))
    expect(paper.scroller.scrollTop).toBe(0)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("畳んであれば、先に開き、開いた並びで描き直してから移る", () => {
    const first = addTurn(0, [600])
    const second = addTurn(1, [100, 900])
    addTurn(2, [900])
    fold(second, 80)
    const view = open("resting")
    view.show({ forms: { 1: "folded" } })

    act(() => {
      travelToTurn(1, { folded: "open", focus: "stay" })
    })
    expect([...useOpenedTurns.getState().turnIds]).toEqual([1])
    expect(useTurnTravel.getState().travel.kind).toBe("turn")

    view.show({ forms: { 1: "opened" } }, () => {
      second.setAttribute("data-turn-form", "opened")
      second.append(paperRow(900))
    })
    expect(paper.topOf(second)).toBe(0)
    expect(paper.topOf(first)).toBe(-600)
    expect(useTurnTravel.getState().travel).toEqual({ kind: "none" })
  })

  it("移ったあとで中身が描かれて伸びても、依頼の上端に留まり、次のカードを追わない", () => {
    addTurn(0, [600])
    const second = addTurn(1, [100])
    const third = addTurn(2, [600])
    addTurn(3, [900])
    fold(second, 80)
    fold(third, 80)
    const view = open("resting")
    view.show({ forms: { 1: "folded", 2: "folded" } })
    act(() => {
      travelToTurn(1, { folded: "open", focus: "stay" })
    })
    view.show({ forms: { 1: "opened", 2: "folded" } }, () => {
      second.setAttribute("data-turn-form", "opened")
    })

    view.show({ count: 2 }, () => {
      second.append(paperRow(2000))
    })

    expect(paper.topOf(second)).toBe(0)
  })

  it("キーで移ったら、畳んだまま、カードのボタンへフォーカスを移す", () => {
    const first = addTurn(0, [600])
    addTurn(1, [900])
    fold(first, 80)
    const view = open("resting")
    view.show({ forms: { 0: "folded" } })

    act(() => {
      travelToTurn(0, { folded: "keep", focus: "turn" })
    })

    expect(useOpenedTurns.getState().turnIds.size).toBe(0)
    expect(document.activeElement).toBe(first.querySelector("button"))
  })

  it("並びに無いやり取りの要求は、動かさずに捨てる", () => {
    addTurn(0, [900])
    open("resting")
    userScrollTo(200)

    act(() => {
      travelToTurn(42, { folded: "open", focus: "stay" })
    })

    expect(paper.scroller.scrollTop).toBe(200)
    expect(useTurnTravel.getState().travel).toEqual({ kind: "none" })
  })
})

const CARD = 80

/** カードと、開くと下に出る全文を持つ、畳んだやり取り。開閉の store に従って全文を出し入れする。 */
function addCard(id: number, bodyHeight: number): HTMLElement {
  const element = addTurn(id, [])
  fold(element, CARD)
  const body = paperRow(bodyHeight, { "data-reading-row": `${String(id)}/say:1` })
  unsubscribes.push(
    useOpenedTurns.subscribe(({ turnIds }) => {
      if (turnIds.has(id)) {
        element.setAttribute("data-turn-form", "opened")
        element.append(body)
      } else {
        element.setAttribute("data-turn-form", "folded")
        body.remove()
      }
    }),
  )
  return element
}

function toggle(view: View, turnId: number): void {
  act(() => {
    view.position().toggleTurn(turnId)
  })
}

/** 中身が増えた。 */
function grow(view: View, mutate: () => void): void {
  view.show({ count: ++grown }, mutate)
}

describe("やり取りを開閉したとき", () => {
  it("作業中に末尾で開くと、行は動かず、中身が増えても追従せず、最新へ移る口を出す", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [200])
    const view = open("following")
    expect(paper.topOf(card)).toBe(120)

    toggle(view, 1)
    grow(view, () => paper.root.lastElementChild?.append(paperRow(100)))

    expect(paper.topOf(card)).toBe(120)
    expect(paper.glideTarget()).toBeUndefined()
    expect(view.position().tail.kind).toBe("away")
  })

  it("短い全文を開いて末尾との差が 120px に満たなくても、追従をやめる", () => {
    addTurn(0, [600])
    const card = addCard(1, 100)
    addTurn(2, [200])
    const view = open("following")

    toggle(view, 1)
    grow(view, () => paper.root.lastElementChild?.append(paperRow(100)))

    expect(paper.topOf(card)).toBe(120)
    expect(paper.glideTarget()).toBeUndefined()
  })

  it("滑らかな追従の途中で開くと、追従を止め、押した時点の位置を保つ", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [200])
    const view = open("following")
    grow(view, () => paper.root.lastElementChild?.append(paperRow(300)))
    act(() => {
      paper.glideStep(50)
    })
    const before = paper.topOf(card)

    toggle(view, 1)

    expect(paper.glideTarget()).toBeUndefined()
    expect(paper.topOf(card)).toBe(before)
  })

  it("作業中に上を読んでいれば、開いても閉じても行は動かない", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [900])
    const view = open("following")
    userScrollTo(400)

    toggle(view, 1)
    expect(paper.topOf(card)).toBe(200)
    toggle(view, 1)
    expect(paper.topOf(card)).toBe(200)
  })

  it("閉じた結果、末尾に着いたら、次に中身が増えたときから追従する", () => {
    addTurn(0, [600])
    addCard(1, 500)
    addTurn(2, [200])
    const view = open("following")
    toggle(view, 1)

    toggle(view, 1)
    expect(view.position().tail).toEqual({ kind: "none" })
    grow(view, () => paper.root.lastElementChild?.append(paperRow(100)))

    expect(paper.glideTarget()).toBe(580)
  })

  it.each(["asking", "resting"] as const)(
    "%s のあいだは、開いても閉じても行は動かない",
    (stage) => {
      addTurn(0, [600])
      const card = addCard(1, 500)
      addTurn(2, [200])
      const view = open(stage)
      userScrollTo(480)

      toggle(view, 1)
      expect(paper.topOf(card)).toBe(120)
      toggle(view, 1)
      expect(paper.topOf(card)).toBe(120)
    },
  )

  it("閉じる直前の姿を描いているあいだに開くと、確定版に替わったあとも行は動かない", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [200])
    const view = open("following")
    view.show({ stage: "leaving" })

    toggle(view, 1)
    view.show({ stage: "resting" })

    expect(paper.topOf(card)).toBe(120)
  })

  it("行の上端が線より上に隠れたカードを開くと、行の上端が線に来る", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [900])
    const view = open("resting")
    userScrollTo(620)

    toggle(view, 1)

    expect(paper.topOf(card)).toBe(0)
  })

  it("線に留まった行を閉じると、カードの上端が線に来る", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [600])
    const view = open("resting")
    userScrollTo(600)
    toggle(view, 1)
    userScrollTo(700)

    toggle(view, 1)

    expect(paper.topOf(card)).toBe(0)
  })

  it("先頭の近くで閉じて、上に残る高さが足りないときは、先頭で止まる", () => {
    addTurn(0, [50])
    const card = addCard(1, 500)
    card.style.scrollMarginTop = "100px"
    paper.root.firstElementChild?.setAttribute("style", "scroll-margin-top: 100px")
    addTurn(2, [900])
    const view = open("resting")
    userScrollTo(0)
    toggle(view, 1)
    userScrollTo(300)

    toggle(view, 1)

    expect(paper.scroller.scrollTop).toBe(0)
    expect(paper.topOf(card)).toBe(50)
  })

  it.each(["following", "asking"] as const)(
    "%s のあいだに閉じて、下に残る高さが足りないときは、末尾で止まる",
    (stage) => {
      addTurn(0, [600])
      const card = addCard(1, 500)
      addTurn(2, [200])
      const view = open(stage)
      userScrollTo(480)
      toggle(view, 1)
      userScrollTo(700)

      toggle(view, 1)

      expect(paper.scroller.scrollTop).toBe(480)
      expect(paper.topOf(card)).toBe(120)
    },
  )

  it("開いたあとに、上や中の高さが変わっても、行は動かない", () => {
    addTurn(0, [600])
    const card = addCard(1, 500)
    addTurn(2, [200])
    const view = open("following")
    toggle(view, 1)

    grow(view, () => paper.root.prepend(paperRow(250)))
    grow(view, () => card.append(paperRow(300)))

    expect(paper.topOf(card)).toBe(120)
  })
})

describe("読んでいたやり取りが畳まれたとき", () => {
  it("カードを、読む面の上端より上に隠さない", () => {
    addTurn(0, [600])
    const second = addTurn(1, [100, 900])
    addTurn(2, [900])
    const view = open("resting")
    userScrollTo(1200)

    view.show({ forms: { 1: "folded" }, count: 2 }, () => {
      fold(second, 80)
    })

    expect(paper.topOf(second)).toBe(0)
  })

  it("読んでいる行より上のやり取りが畳まれても、読んでいる行は動かない", () => {
    const first = addTurn(0, [100, 900])
    const second = addTurn(1, [100, 900])
    addTurn(2, [900])
    const view = open("resting")
    userScrollTo(1200)
    expect(paper.topOf(second)).toBe(-200)

    view.show({ forms: { 0: "folded" }, count: 2 }, () => {
      fold(first, 80)
    })

    expect(paper.topOf(second)).toBe(-200)
  })
})

/** 全文のやり取りで、畳み終えたら80px のカードになる。 */
function addWaitingTurn(id: number, heights: readonly number[]): HTMLElement {
  const element = addTurn(id, heights)
  unsubscribes.push(
    useFoldedTurns.subscribe(({ turnIds }) => {
      if (turnIds.has(id) && element.getAttribute("data-turn-form") === "full") {
        fold(element, CARD)
      }
    }),
  )
  return element
}

function waitFold(): void {
  act(() => {
    vi.advanceTimersByTime(150)
  })
}

describe("古い全文を畳む", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("読む面の外に出たものを、少し待ってから、読んでいる行を動かさずに畳む", () => {
    const first = addWaitingTurn(0, [100, 900])
    const second = addWaitingTurn(1, [100, 900])
    for (const id of [2, 3, 4]) {
      addWaitingTurn(id, [900])
    }
    open("resting")
    userScrollTo(1200)

    expect(first.getAttribute("data-turn-form")).toBe("full")
    waitFold()

    expect(first.getAttribute("data-turn-form")).toBe("folded")
    expect(second.getAttribute("data-turn-form")).toBe("full")
    expect(paper.topOf(second)).toBe(-200)
  })

  it("中にフォーカスがあるあいだは残り、外れてから畳む", () => {
    const first = addWaitingTurn(0, [600])
    for (const id of [1, 2, 3]) {
      addWaitingTurn(id, [900])
    }
    const button = document.createElement("button")
    first.querySelector("div")?.append(button)
    button.focus()
    open("resting")
    userScrollTo(1200)
    waitFold()
    expect(first.getAttribute("data-turn-form")).toBe("full")

    act(() => {
      button.blur()
      button.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
    })
    waitFold()

    expect(first.getAttribute("data-turn-form")).toBe("folded")
  })

  it("消えている途中は畳まず、替わったあとに畳む", () => {
    const first = addWaitingTurn(0, [600])
    for (const id of [1, 2, 3]) {
      addWaitingTurn(id, [900])
    }
    const view = open("following")
    view.show({ stage: "leaving" })
    userScrollTo(1200)
    waitFold()
    expect(first.getAttribute("data-turn-form")).toBe("full")

    view.show({ stage: "resting" })
    userScrollTo(1201)
    waitFold()

    expect(first.getAttribute("data-turn-form")).toBe("folded")
  })

  it("先頭のやり取りが外れても、読んでいる行は動かない", () => {
    const first = addTurn(0, [100, 900])
    const second = addTurn(1, [100, 900])
    addTurn(2, [900])
    const view = open("resting")
    userScrollTo(1200)
    expect(paper.topOf(second)).toBe(-200)

    view.show({ count: 2 }, () => {
      first.remove()
    })

    expect(paper.topOf(second)).toBe(-200)
  })
})

describe("ほかの画面から戻ったとき", () => {
  it("上を読んでいたら、隠れているあいだに中身が増えても、読んでいた行を同じ位置に出す", () => {
    addTurn(0, [300, 500])
    const second = addTurn(1, [100, 2000])
    const view = open("resting")
    userScrollTo(900)
    expect(paper.topOf(second)).toBe(-100)

    view.show({ hidden: true })
    paper.scroller.scrollTo({ top: 0, behavior: "instant" })
    view.show({ hidden: false, count: 2 }, () => {
      paper.root.prepend(paperRow(250))
    })

    expect(paper.topOf(second)).toBe(-100)
  })

  it("作業中に末尾を見ていたら、末尾を見せる", () => {
    addTurn(0, [300, 500])
    const view = open("following")

    view.show({ hidden: true })
    paper.scroller.scrollTo({ top: 0, behavior: "instant" })
    view.show({ hidden: false, count: 2 }, () => {
      paper.root.append(paperRow(250))
    })

    expect(paper.scroller.scrollTop).toBe(650)
  })

  it("ほかの画面からやり取りを選んで戻ったら、選んだ先を優先する", () => {
    const first = addTurn(0, [300, 500])
    addTurn(1, [100, 2000])
    const view = open("resting")
    userScrollTo(900)

    view.show({ hidden: true })
    act(() => {
      travelToTurn(0, { folded: "open", focus: "stay" })
    })
    view.show({ hidden: false })

    expect(paper.topOf(first)).toBe(0)
  })
})

const reading = () => useReadingTurnStore.getState().reading

describe("読んでいるやり取り", () => {
  it("スクロールで、依頼の上端が線を越えた最後の1件へ移る", () => {
    addTurn(0, [300])
    addTurn(1, [300])
    addTurn(2, [900])
    open("resting")
    expect(reading()?.turnId).toBe(2)

    userScrollTo(400)
    expect(reading()?.turnId).toBe(1)
    userScrollTo(0)
    expect(reading()?.turnId).toBe(0)
  })

  it("選んで移った1件は、次に自分でスクロールするまで保ち、自分の位置の補正では外さない", () => {
    const first = addTurn(0, [900])
    addTurn(1, [50])
    const view = open("resting")
    // 短い最新は線に届かないが、頭へ合わせた1件として持つ。
    expect(reading()?.turnId).toBe(1)

    view.show({ count: 2 }, () => first.firstElementChild?.prepend(paperRow(100)))
    act(() => {
      paper.deliverScroll()
    })
    expect(reading()?.turnId).toBe(1)

    userScrollTo(400)
    expect(reading()?.turnId).toBe(0)
  })

  it("作業中に下端を見ていれば最新で、上へ送ると位置に従う", () => {
    addTurn(0, [600])
    addTurn(1, [100])
    const view = open("following")
    view.show({ count: 2 }, () => paper.root.lastElementChild?.append(paperRow(100)))
    act(() => {
      paper.glideStep(1000)
    })
    expect(reading()?.turnId).toBe(1)

    userScrollTo(0)
    expect(reading()?.turnId).toBe(0)
  })

  it("同じやり取りを開くと、番号はそのままで形だけが替わる", () => {
    const card = addCard(0, 900)
    addTurn(1, [900])
    const view = open("resting")
    view.show({ forms: { 0: "folded" } })
    act(() => {
      travelToTurn(0, { folded: "keep", focus: "stay" })
    })
    expect(reading()).toEqual({ turnId: 0, folded: true })

    toggle(view, 0)

    expect(card.getAttribute("data-turn-form")).toBe("opened")
    expect(reading()).toEqual({ turnId: 0, folded: false })
  })

  it("閉じる直前の姿を描いているあいだは、動かさない", () => {
    addTurn(0, [600])
    addTurn(1, [900])
    const view = open("following")
    view.show({ stage: "leaving" })

    userScrollTo(0)

    expect(reading()?.turnId).toBe(1)
  })
})
