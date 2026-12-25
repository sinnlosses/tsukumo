import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  commandQuery,
  CommandSuggestions,
  matchingCommands,
} from "../../../../../../../src/browser/components/page/conversation/components/dispatch/command-suggestion-list.tsx"
import type { CommandDescription } from "../../../../../../../src/shared/session/command-description.ts"

afterEach(() => {
  cleanup()
})

function command(name: string): CommandDescription {
  return { name, description: undefined }
}

describe("commandQuery", () => {
  it("先頭が / で空白が無ければ、文面全体を範囲にする", () => {
    expect(commandQuery("/clear", 6, false)).toEqual({ start: 0, end: 6, term: "clear" })
    expect(commandQuery("/clear", 2, false)).toEqual({ start: 0, end: 6, term: "clear" })
  })

  it.each([
    ["/loop /ne", 9, { start: 6, end: 9, term: "ne" }],
    ["/loop /ne 架空の続き", 9, { start: 6, end: 9, term: "ne" }],
    ["/plugin:loop 架空の文\n/", 19, { start: 18, end: 19, term: "" }],
  ])("文頭がコマンドなら、2語目以降の / の語を範囲にする（%j）", (text, caret, expected) => {
    expect(commandQuery(text, caret, false)).toEqual(expected)
  })

  it.each([
    "clear",
    "/clear now",
    "見て /docs",
    "/plan-tasks /docs/a",
    "/plan-tasks /docs ",
    "/Users/foo /x",
    "/loop a/ne",
    "架空の文\n/loop /ne",
  ])("合図でなければ開かない（%j）", (text) => {
    expect(commandQuery(text, text.length, false)).toBeUndefined()
  })

  it.each(["/clear", "/loop /ne"])("答え待ちのあいだは開かない（%j）", (text) => {
    expect(commandQuery(text, text.length, true)).toBeUndefined()
  })
})

describe("matchingCommands", () => {
  it("前方一致を先に、部分一致をあとに、各グループはアルファベット順で出す", () => {
    const commands = [command("compact"), command("clear"), command("bclear")]

    expect(matchingCommands(commands, "cl").map((c) => c.name)).toEqual(["clear", "bclear"])
  })

  it("合計最大 10 件に絞る", () => {
    const commands = Array.from({ length: 15 }, (_, i) => command(`cmd${String(i)}`))

    expect(matchingCommands(commands, "cmd")).toHaveLength(10)
  })
})

describe("CommandSuggestions", () => {
  it("matches が空のときは何も描かない", () => {
    const { container } = render(
      <CommandSuggestions matches={[]} selectedIndex={0} onSelect={() => {}} />,
    )

    expect(container.innerHTML).toBe("")
  })

  it("選ばれている候補に is-selected クラスが付き、説明があれば添える", () => {
    render(
      <CommandSuggestions
        matches={[
          { name: "clear", description: "架空の説明" },
          { name: "compact", description: undefined },
        ]}
        selectedIndex={1}
        onSelect={() => {}}
      />,
    )

    const items = screen.getAllByRole("listitem")
    expect(items[0]?.className).not.toContain("is-selected")
    expect(items[1]?.className).toContain("is-selected")
    expect(screen.getByText("架空の説明")).toBeDefined()
  })

  it("mousedown で押した候補の index を onSelect に渡す", () => {
    const calls: number[] = []
    render(
      <CommandSuggestions
        matches={[command("clear"), command("compact")]}
        selectedIndex={0}
        onSelect={(index) => calls.push(index)}
      />,
    )

    const secondItem = screen.getAllByRole("listitem").at(1)
    if (secondItem === undefined) {
      throw new Error("2つ目の候補が無い")
    }
    fireEvent.mouseDown(secondItem)

    expect(calls).toEqual([1])
  })
})
