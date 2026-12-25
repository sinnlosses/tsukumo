import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SearchField } from "../../../../../src/browser/components/ui/search-field/search-field.tsx"
import { typedElement } from "../../../../typed-element.ts"

afterEach(() => {
  cleanup()
})

describe("SearchField", () => {
  it("combobox として名前・一覧・選んでいる行を指し、入力した値と押したキーを渡す", () => {
    const onChange = vi.fn<(value: string) => void>()
    const onKeyDown = vi.fn<() => void>()
    render(
      <SearchField
        label="ダミーを探す"
        value="a"
        onChange={onChange}
        listId="dummy-list"
        activeOptionId="dummy-option"
        onKeyDown={onKeyDown}
        placeholder="ダミー"
      />,
    )

    const field = typedElement(
      screen.getByRole("combobox", { name: "ダミーを探す" }),
      HTMLInputElement,
      "ダミーの <input>",
    )
    expect(field.type).toBe("text")
    expect(field.getAttribute("aria-controls")).toBe("dummy-list")
    expect(field.getAttribute("aria-activedescendant")).toBe("dummy-option")
    fireEvent.change(field, { target: { value: "ab" } })
    expect(onChange).toHaveBeenCalledWith("ab")
    fireEvent.keyDown(field, { key: "ArrowDown" })
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })

  it("matchTail を渡さなければ「語を消す」を置かない", () => {
    render(
      <SearchField
        label="ダミーを探す"
        value="a"
        onChange={() => {}}
        listId="dummy-list"
        onKeyDown={() => {}}
      />,
    )

    expect(screen.queryByRole("button", { name: "語を消す" })).toBeNull()
  })

  it("matchTail を渡すと件数を出し、「語を消す」は欄のフォーカスを奪わずに空の語を渡す", () => {
    const onChange = vi.fn<(value: string) => void>()
    const field = (visible: boolean) => (
      <SearchField
        label="ダミーを探す"
        value="a"
        onChange={onChange}
        listId="dummy-list"
        onKeyDown={() => {}}
        matchTail={{ visible, matchCount: 3 }}
      />
    )
    const { rerender } = render(field(true))

    expect(screen.getByText("3件")).toBeDefined()
    const clear = screen.getByRole("button", { name: "語を消す" })
    expect(clear.getAttribute("tabindex")).toBe("0")
    // false は preventDefault されたことを表す。
    expect(fireEvent.mouseDown(clear)).toBe(false)
    fireEvent.click(clear)
    expect(onChange).toHaveBeenCalledWith("")

    rerender(field(false))
    expect(clear.getAttribute("tabindex")).toBe("-1")
  })
})
