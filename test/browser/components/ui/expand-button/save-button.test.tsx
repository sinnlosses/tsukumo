import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { SaveButton } from "../../../../../src/browser/components/ui/expand-button/save-button.tsx"

describe("SaveButton", () => {
  // 頭は狭い幅で字を隠すので字が専用の要素に入り、帯は字をアイコンと同じ要素に置く。
  it.each([
    { placement: "head", iconBesideText: false },
    { placement: "bar", iconBesideText: true },
  ] as const)("$placement の字の置き方", ({ placement, iconBesideText }) => {
    render(<SaveButton placement={placement} state="idle" className="" onClick={() => {}} />)

    expect(screen.getByRole("button", { name: "HTML で保存" })).toBeDefined()
    expect(screen.getByText("HTML で保存").querySelector("svg") !== null).toBe(iconBesideText)
  })

  it.each(["head", "bar"] as const)("%s は保存している間は押せない", (placement) => {
    const onClick = vi.fn<() => void>()
    render(<SaveButton placement={placement} state="saving" className="" onClick={onClick} />)
    const button = screen.getByRole("button", { name: "保存しています" })

    fireEvent.click(button)

    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(onClick).not.toHaveBeenCalled()
  })
})
