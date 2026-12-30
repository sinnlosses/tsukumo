import { act, render } from "@testing-library/react"
import { Activity, type ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { PaperStage } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/position-move.ts"
import type { TurnForm } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-stream.ts"
import {
  type PaperPosition,
  usePaperPosition,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/hooks/use-paper-position.ts"
import { useOpenedTurns } from "../../../../../../../../src/browser/components/page/conversation/stores/opened-turn.ts"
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

beforeEach(() => {
  paper = createPaperScroller(PORT)
})

afterEach(() => {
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
    expect(view.position()).toEqual({ tail: { kind: "none" }, readingPast: false })

    userScrollTo(700)
    expect(view.position()).toEqual({ tail: { kind: "newest" }, readingPast: true })

    act(travelToNewest)
    expect(paper.scroller.scrollTop).toBe(800)
    expect(view.position().tail).toEqual({ kind: "none" })
  })

  it("位置の丸めで依頼の上端が 1px に満たないだけ下に残っても、最新へ移る口を出さない", () => {
    addTurn(0, [300, 500.7])
    addTurn(1, [100, 2000])
    const view = open("resting")

    userScrollTo(800)
    expect(view.position()).toEqual({ tail: { kind: "none" }, readingPast: false })

    userScrollTo(799)
    expect(view.position()).toEqual({ tail: { kind: "newest" }, readingPast: true })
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
