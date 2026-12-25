import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  Button,
  type ButtonProps,
} from "../../../../../src/browser/components/ui/button/button.tsx"

afterEach(() => {
  cleanup()
})

const BASE_PROPS = {
  variant: "secondary",
  size: "secondary",
  pressed: "none",
  disabled: false,
  ariaLabel: undefined,
  disclosure: { kind: "none" },
  title: undefined,
  className: "",
  onClick: () => {},
} satisfies Omit<ButtonProps, "children">

function renderButton(props: Omit<ButtonProps, "children">): HTMLElement {
  render(<Button {...props}>content</Button>)
  return screen.getByRole("button")
}

describe("Button", () => {
  it("押すと onClick を呼ぶ", () => {
    const onClick = vi.fn<() => void>()
    const element = renderButton({ ...BASE_PROPS, onClick })
    fireEvent.click(element)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('disabled のときは押しても onClick を呼ばず、aria-disabled="true" が付く', () => {
    const onClick = vi.fn<() => void>()
    const element = renderButton({ ...BASE_PROPS, disabled: true, onClick })
    expect(element.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(element)
    expect(onClick).not.toHaveBeenCalled()
  })

  it("disabled=true でも native の disabled 属性は付かない（フォーカスは残る）", () => {
    const element = renderButton({ ...BASE_PROPS, disabled: true })
    expect(element.hasAttribute("disabled")).toBe(false)
    element.focus()
    expect(document.activeElement).toBe(element)
  })

  it("disclosure: expander は aria-expanded だけを付ける", () => {
    const element = renderButton({
      ...BASE_PROPS,
      disclosure: { kind: "expander", expanded: true },
    })
    expect(element.getAttribute("aria-expanded")).toBe("true")
    expect(element.hasAttribute("aria-controls")).toBe(false)
  })

  it("disclosure: expander に controls を渡すと aria-controls も付ける", () => {
    const element = renderButton({
      ...BASE_PROPS,
      disclosure: { kind: "expander", expanded: true, controls: "dummy-panel" },
    })
    expect(element.getAttribute("aria-expanded")).toBe("true")
    expect(element.getAttribute("aria-controls")).toBe("dummy-panel")
  })

  it("disclosure: dialog に expanded と ref を渡すと aria-expanded を付け、ref に button 要素を渡す", () => {
    const ref = createRef<HTMLButtonElement>()
    const element = renderButton({
      ...BASE_PROPS,
      disclosure: { kind: "dialog", expanded: false, ref },
    })
    expect(element.getAttribute("aria-haspopup")).toBe("dialog")
    expect(element.getAttribute("aria-expanded")).toBe("false")
    expect(element.hasAttribute("aria-controls")).toBe(false)
    expect(ref.current).toBe(element)
  })

  it("disclosure: popover は aria-expanded と aria-controls を付け、ref に button 要素を渡す", () => {
    const ref = createRef<HTMLButtonElement>()
    const element = renderButton({
      ...BASE_PROPS,
      disclosure: { kind: "popover", popup: "menu", ref, expanded: true, controls: "dummy-panel" },
    })
    expect(element.getAttribute("aria-expanded")).toBe("true")
    expect(element.getAttribute("aria-controls")).toBe("dummy-panel")
    expect(ref.current).toBe(element)
  })

  it("disclosure: popover で controls を省くと aria-controls を付けず、aria-expanded と ref は付ける", () => {
    const ref = createRef<HTMLButtonElement>()
    const element = renderButton({
      ...BASE_PROPS,
      disclosure: { kind: "popover", popup: "none", ref, expanded: false },
    })
    expect(element.hasAttribute("aria-controls")).toBe(false)
    expect(element.getAttribute("aria-expanded")).toBe("false")
    expect(ref.current).toBe(element)
  })

  it("aria-haspopup は disclosure だけで決まる（none・expander は付けず、dialog は dialog、popover は menu）", () => {
    const ref = createRef<HTMLButtonElement>()
    const attributes = (
      [
        { kind: "none" },
        { kind: "expander", expanded: false },
        { kind: "dialog" },
        { kind: "popover", popup: "menu", ref, expanded: false, controls: "dummy-panel" },
        { kind: "popover", popup: "none", ref, expanded: false, controls: "dummy-panel" },
      ] satisfies readonly ButtonProps["disclosure"][]
    ).map((disclosure) => {
      const element = renderButton({ ...BASE_PROPS, disclosure })
      const found = [element.getAttribute("aria-haspopup"), element.getAttribute("aria-expanded")]
      cleanup()
      return found
    })
    expect(attributes).toEqual([
      [null, null],
      [null, "false"],
      ["dialog", null],
      ["menu", "false"],
      [null, "false"],
    ])
  })

  it("hasMountFocus は Dialog の外でも、描いた直後にフォーカスを置く", () => {
    const element = renderButton({ ...BASE_PROPS, hasMountFocus: true })
    expect(document.activeElement).toBe(element)
  })

  it('busy のときだけ aria-busy="true" が付く', () => {
    expect(renderButton({ ...BASE_PROPS, busy: true }).getAttribute("aria-busy")).toBe("true")
    cleanup()
    expect(renderButton({ ...BASE_PROPS, busy: false }).hasAttribute("aria-busy")).toBe(false)
  })

  it("attributes の data 属性を button に載せる", () => {
    const element = renderButton({ ...BASE_PROPS, attributes: { "data-dummy-count": "3" } })
    expect(element.getAttribute("data-dummy-count")).toBe("3")
  })

  it("disclosure: opener は押すとフォーカスを置いて onClick を呼び、aria-haspopup・aria-expanded を付けない", () => {
    const onClick = vi.fn<() => void>()
    const element = renderButton({ ...BASE_PROPS, disclosure: { kind: "opener" }, onClick })
    fireEvent.click(element)
    expect(document.activeElement).toBe(element)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(element.hasAttribute("aria-haspopup")).toBe(false)
    expect(element.hasAttribute("aria-expanded")).toBe(false)
  })

  it("押された状態を持つときは、data-button-variant が variant の名前になる", () => {
    const element = renderButton({ ...BASE_PROPS, variant: "outline", pressed: "off" })
    expect(element.getAttribute("data-button-variant")).toBe("outline")
  })

  it("ariaLabel・title を渡さないと aria-label・title は付かない", () => {
    const { ariaLabel: _label, title: _title, ...rest } = BASE_PROPS
    const element = renderButton(rest)
    expect(element.hasAttribute("aria-label")).toBe(false)
    expect(element.hasAttribute("title")).toBe(false)
  })
})
