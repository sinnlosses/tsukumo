import { afterEach, describe, expect, it } from "vitest"

import { useSessionSwitcherRequest } from "../../../src/browser/stores/session-switcher-request.ts"
import { checkedSessionId } from "../../fixture/session-id.ts"

afterEach(() => {
  useSessionSwitcherRequest.setState(useSessionSwitcherRequest.getInitialState(), true)
})

function store(): ReturnType<typeof useSessionSwitcherRequest.getState> {
  return useSessionSwitcherRequest.getState()
}

describe("セッションを選ぶ面の開閉", () => {
  it("題を押した一覧から切り替え画面を開くと、面は切り替え画面だけになり、一覧の口を引き継ぐ", () => {
    const title = document.createElement("button")
    store().openMenu(1, title)
    store().openSwitcher(2, document.createElement("button"), checkedSessionId("fa000000-0000"))

    expect(store().surface).toEqual({
      kind: "browser",
      openedAt: 2,
      opener: title,
      chosen: "fa000000-0000",
    })
  })

  it("切り替え画面を開いたまま開き直しても、最初の口を引き継ぐ", () => {
    const first = document.createElement("button")
    store().openSwitcher(1, first)
    store().openSwitcher(2, document.createElement("button"))

    expect(store().surface).toMatchObject({ kind: "browser", openedAt: 2, opener: first })
  })

  it("開いていない面の close は、開いている面を閉じない", () => {
    store().openMenu(1, document.createElement("button"))
    store().close("browser")
    expect(store().surface.kind).toBe("menu")

    store().openSwitcher(2)
    store().close("menu")
    expect(store().surface.kind).toBe("browser")

    store().close("browser")
    expect(store().surface).toEqual({ kind: "closed" })
  })
})
