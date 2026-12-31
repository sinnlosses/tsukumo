// 狭い画面の切り替え画面の、一覧と1件のまとめの入れ替え。

import { fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  callsOf,
  openSwitcher,
  pressInSearch,
  renderNav,
  rowBody,
  searchBox,
  selectedRowText,
  sessionRow,
  useSessionSwitcherHarness,
} from "../../../../session-switcher-harness.tsx"

useSessionSwitcherHarness("phone")

function listShown(): boolean {
  return screen.queryByRole("grid", { name: "セッション" }) !== null
}

function digestRequests(): readonly unknown[] {
  return callsOf("sessionDigest/read").map((call) => call.input)
}

describe("狭い画面の切り替え画面", () => {
  it("一覧だけのあいだは、↑↓ で選びを動かしても1件の中身を要求しない", () => {
    renderNav({})
    openSwitcher()

    pressInSearch("ArrowDown")

    expect(selectedRowText()).toContain("架空の古い作業")
    expect(listShown()).toBe(true)
    expect(screen.queryByRole("button", { name: "戻る" })).toBeNull()
    expect(digestRequests()).toEqual([])
    expect(callsOf("sessionDigest/turns")).toEqual([])
  })

  it("行を押すとまとめに替わり、「戻る」で、選んだ行のまま一覧へ戻る", async () => {
    renderNav({})
    openSwitcher()
    expect(searchBox().getAttribute("aria-activedescendant")).toBe(
      sessionRow(/架空の昨日の作業/u).id,
    )

    fireEvent.click(rowBody(sessionRow(/架空の古い作業/u)))

    expect(await screen.findByText("架空の要約の一段落目。")).toBeDefined()
    expect(listShown()).toBe(false)
    expect(searchBox().getAttribute("aria-activedescendant")).toBeNull()
    expect(digestRequests()).toEqual([{ sessionId: "c3000000-0000" }])

    fireEvent.click(screen.getByRole("button", { name: "戻る" }))

    expect(listShown()).toBe(true)
    expect(selectedRowText()).toContain("架空の古い作業")
    expect(screen.queryByText("架空の要約の一段落目。")).toBeNull()
  })

  it.each([
    [
      "語を打つ",
      () => {
        fireEvent.change(searchBox(), { target: { value: "架空" } })
      },
    ],
    [
      "軸を替える",
      () => {
        fireEvent.click(screen.getByRole("radio", { name: "作業ツリー" }))
      },
    ],
  ])("まとめを出しているあいだに%sと、一覧へ戻る", (_name, narrow) => {
    renderNav({})
    openSwitcher()
    fireEvent.click(rowBody(sessionRow(/架空の古い作業/u)))
    expect(listShown()).toBe(false)

    narrow()

    expect(listShown()).toBe(true)
  })

  it("「閉じる」と「＋ 新しいセッション」は、一覧でもまとめでも出る", () => {
    renderNav({})
    openSwitcher()
    const headButtons = (): number =>
      screen.getAllByRole("button", { name: /^(＋ 新しいセッション|閉じる)$/u }).length
    expect(headButtons()).toBe(2)

    fireEvent.click(rowBody(sessionRow(/架空の古い作業/u)))

    expect(headButtons()).toBe(2)
  })
})
