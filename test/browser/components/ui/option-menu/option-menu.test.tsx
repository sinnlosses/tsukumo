import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  OptionMenu,
  type OptionMenuItem,
  type OptionMenuProps,
} from "../../../../../src/browser/components/ui/option-menu/option-menu.tsx"

function item(key: string, selected: boolean): OptionMenuItem {
  return { key, mark: "", label: key, description: "", selected, onSelect: () => {} }
}

function open(presentation: OptionMenuProps["presentation"]): void {
  render(
    <OptionMenu
      label="架空の一覧"
      triggerLabel="架空の口"
      trigger="口"
      presentation={presentation}
      items={[item("甲", false), item("乙", true), item("丙", false)]}
      className=""
    />,
  )
  fireEvent.click(screen.getByRole("button", { name: "架空の口" }))
}

describe("OptionMenu", () => {
  it("重なる一覧では、行が menuitemradio で、選んだ行だけ aria-checked が true", () => {
    open("popover")
    const rows = screen.getAllByRole("menuitemradio")
    expect(rows.map((row) => row.getAttribute("aria-checked"))).toEqual(["false", "true", "false"])
  })

  it("下から上がる板では、選んだ行の読み上げの名前にだけ選択中が入る", async () => {
    open("bottom-sheet")
    const rows = await screen.findAllByRole("listitem")
    const names = rows.map((row) => row.textContent ?? "")
    expect(names.map((name) => name.includes("選択中"))).toEqual([false, true, false])
  })
})
