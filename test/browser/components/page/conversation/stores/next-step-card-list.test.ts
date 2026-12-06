import { afterEach, describe, expect, it } from "vitest"

import {
  nextStepCardsShown,
  useNextStepCards,
} from "../../../../../../src/browser/components/page/conversation/stores/next-step-card-list.ts"

afterEach(() => {
  useNextStepCards.setState(useNextStepCards.getInitialState(), true)
})

describe("useNextStepCards", () => {
  it("区画が付くと出ている扱いになり、依頼を送って消すと次の区画が付くまで出ていない扱いになる", () => {
    const store = useNextStepCards.getState()
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(false)

    store.attach("1:0")
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(true)

    store.dismiss()
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(false)

    store.attach("2:0")
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(true)
  })

  it("外すのは今の区画だけで、先に付いた次の区画は残す", () => {
    const store = useNextStepCards.getState()
    store.attach("1:0")
    store.attach("2:0")

    store.detach("1:0")
    expect(useNextStepCards.getState().shownKey).toBe("2:0")

    store.detach("2:0")
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(false)
  })
})
