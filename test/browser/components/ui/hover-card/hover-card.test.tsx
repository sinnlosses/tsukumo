import { act, render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { HoverCard } from "../../../../../src/browser/components/ui/hover-card/hover-card.tsx"

describe("HoverCard", () => {
  it("口にフォーカスが来ると、頭の行と本文の札が出て、口の説明に結ばれる", () => {
    const { container } = render(
      <HoverCard kind="頭の行" text="札の本文" placement="below">
        <button type="button">口</button>
      </HoverCard>,
    )
    const button = container.querySelector("button")
    if (button === null) throw new Error("口のボタンが無い")
    act(() => {
      button.focus()
    })
    const card = document.querySelector("[class*='hover-card']")
    expect(card?.textContent).toBe("頭の行札の本文")
    const describedBy = button.getAttribute("aria-describedby") ?? ""
    expect(describedBy).not.toBe("")
    expect(
      describedBy
        .split(" ")
        .some((id) => document.getElementById(id)?.textContent === "頭の行札の本文"),
    ).toBe(true)
  })
})
