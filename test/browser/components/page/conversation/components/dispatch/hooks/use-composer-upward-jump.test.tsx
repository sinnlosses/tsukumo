import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { useComposerDraft } from "../../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useFavorVisibility } from "../../../../../../../../src/browser/components/page/conversation/stores/favor-visibility.ts"
import {
  NEXT_STEP_CARDS_ID,
  useNextStepCards,
} from "../../../../../../../../src/browser/components/page/conversation/stores/next-step-card-list.ts"
import { useInquiryJump } from "../../../../../../../../src/browser/stores/inquiry-jump.ts"
import { PERMISSION_PENDING } from "../composer-pending-harness.ts"
import { key, press, renderUseComposer } from "./use-composer-fixture.ts"

/** 入力欄が空のときの ↑ で、待っている用件（お伺い・お願い）へ移る規則だけを測る。 */

function reset(): void {
  useNextStepCards.setState(useNextStepCards.getInitialState(), true)
  useFavorVisibility.setState(useFavorVisibility.getInitialState(), true)
  useInquiryJump.setState(useInquiryJump.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
}

beforeEach(reset)
afterEach(() => {
  cleanup()
  reset()
  document.body.replaceChildren()
})

describe("useComposer の ↑ で用件へ移る", () => {
  it("お伺いを待っていて入力欄が空なら、お伺いの最初の選択肢へフォーカスを移して処理済みにする", () => {
    const { result } = renderUseComposer({ pending: [PERMISSION_PENDING] })

    const pressed = key("ArrowUp")
    act(() => {
      expect(result.current.input.onKeyDown(pressed)).toBe(true)
    })

    expect(pressed.prevented()).toBe(true)
    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
  })

  it("字があるときの ↑ は処理せず、カーソルの移動のまま", () => {
    const { result } = renderUseComposer({ pending: [PERMISSION_PENDING] })
    act(() => {
      result.current.input.onChange({ text: "架空の依頼", caret: 5 })
    })

    const pressed = press(result, key("ArrowUp"))

    expect(pressed.prevented()).toBe(false)
    expect(useInquiryJump.getState().jump.signal).toBe(0)
  })

  it("修飾キー付き・変換中の ↑ と、待っている用件が無いときの ↑ は処理しない", () => {
    const { result: waiting } = renderUseComposer({ pending: [PERMISSION_PENDING] })
    press(waiting, key("ArrowUp", { meta: true }))
    press(waiting, key("ArrowUp", { shift: true }))
    press(waiting, key("ArrowUp", { ctrl: true }))
    press(waiting, { ...key("ArrowUp"), isComposing: true })
    cleanup()
    const { result: idle } = renderUseComposer()
    const pressed = press(idle, key("ArrowUp"))

    expect(pressed.prevented()).toBe(false)
    expect(useInquiryJump.getState().jump.signal).toBe(0)
  })

  it("お願いを待っていて入力欄が空なら、お願いの最初の口へフォーカスを移す。見えているときも効く", () => {
    const { result } = renderUseComposer()
    const favor = document.createElement("div")
    favor.id = "favor-a"
    favor.scrollIntoView = () => {}
    const first = document.createElement("button")
    favor.append(first, document.createElement("button"))
    document.body.append(favor)
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
      useFavorVisibility.getState().setVisible(true)
    })

    const pressed = press(result, key("ArrowUp"))

    expect(pressed.prevented()).toBe(true)
    expect(document.activeElement).toBe(first)
  })

  it("お伺いとお願いが並ぶときは、お伺いを先に受ける", () => {
    const { result } = renderUseComposer({ pending: [PERMISSION_PENDING] })
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
    })

    press(result, key("ArrowUp"))

    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
  })

  /** 区画「次の一手」（頭の「ほか n 件」と、カードのボタン2つ）とお願いの欄を置く。 */
  function placeCardsAndFavor(): {
    readonly firstCard: HTMLElement
    readonly scrolled: readonly (boolean | ScrollIntoViewOptions | undefined)[]
    readonly favorAction: HTMLElement
  } {
    const scrolled: (boolean | ScrollIntoViewOptions | undefined)[] = []
    const section = document.createElement("section")
    section.id = NEXT_STEP_CARDS_ID
    section.scrollIntoView = (options) => {
      scrolled.push(options)
    }
    const more = document.createElement("button")
    const list = document.createElement("ul")
    const cards = [document.createElement("li"), document.createElement("li")]
    const firstCard = document.createElement("button")
    cards[0]?.append(firstCard)
    cards[1]?.append(document.createElement("button"))
    list.append(...cards)
    section.append(more, list)
    const favor = document.createElement("div")
    favor.id = "favor-a"
    favor.scrollIntoView = () => {}
    const favorAction = document.createElement("button")
    favor.append(favorAction)
    document.body.append(section, favor)
    act(() => {
      useNextStepCards.getState().attach("1:0")
      useFavorVisibility.getState().attach("favor-a")
    })
    return { firstCard, scrolled, favorAction }
  }

  it("↑ は お伺い → 区画「次の一手」の先頭のカード → お願い の順に、最初にあるものへ移り、区画は見える範囲へ寄せる", () => {
    const { result: withInquiry } = renderUseComposer({ pending: [PERMISSION_PENDING] })
    const { firstCard, scrolled } = placeCardsAndFavor()
    press(withInquiry, key("ArrowUp"))
    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
    cleanup()

    const { result } = renderUseComposer()
    press(result, key("ArrowUp"))

    expect(document.activeElement).toBe(firstCard)
    expect(scrolled).toEqual([{ block: "nearest" }])
  })

  it("依頼を送って区画を消したあとの ↑ は区画を飛ばしてお願いへ移る", () => {
    const { result } = renderUseComposer()
    const { favorAction } = placeCardsAndFavor()
    act(() => {
      useNextStepCards.getState().dismiss()
    })

    press(result, key("ArrowUp"))

    expect(document.activeElement).toBe(favorAction)
  })

  it("依頼を送って外したお願いへは移らない", () => {
    const { result } = renderUseComposer()
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
      useFavorVisibility.getState().dismiss()
    })

    const pressed = press(result, key("ArrowUp"))

    expect(pressed.prevented()).toBe(false)
  })
})
