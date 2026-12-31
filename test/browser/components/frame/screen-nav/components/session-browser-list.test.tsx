import { fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { SessionReportListing } from "../../../../../../src/shared/session/session-report-index.ts"
import { checkedReportArchiveId } from "../../../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { rpcOutput } from "../../../../rpc-fetch-stub.ts"
import type { SentCommand } from "../../../../session-store.ts"
import {
  findSessionRow,
  groupLabels,
  openSwitcher,
  pressInSearch,
  renderNav,
  rowBody,
  rowTexts,
  searchBox,
  selectedRowText,
  session,
  sessionRow,
  SESSIONS,
  useSessionSwitcherHarness,
} from "../../../../session-switcher-harness.tsx"

useSessionSwitcherHarness("wide")

/** 先頭はいま出しているセッション。題の番号は描く順での位置（1起点）。 */
const MANY = Array.from({ length: 150 }, (_, index) =>
  session(
    index === 0 ? "fa000000-0000" : `${String(index)}-0000`,
    `架空の作業 ${String(index + 1)} 番`,
    index * 1000,
  ),
)

const MORE = /続きを表示する/u

function drawnCount(): number {
  return rowTexts().length
}

describe("切り替え画面の一覧の、描く件数", () => {
  it("100件まで描き、末尾のボタンで続きを描いても選びは動かない", () => {
    renderNav({ sessions: MANY })
    openSwitcher()
    expect(drawnCount()).toBe(100)
    expect(screen.getByText("150件")).toBeDefined()
    const selected = selectedRowText()

    fireEvent.click(screen.getByRole("button", { name: "続きを表示する（残り 50 件）" }))

    expect(drawnCount()).toBe(150)
    expect(screen.queryByRole("button", { name: MORE })).toBeNull()
    expect(selectedRowText()).toBe(selected)
  })

  it("100件目で ↓ を押すと続きを描き、101件目を選ぶ", () => {
    renderNav({ sessions: MANY })
    openSwitcher("99-0000")
    expect(selectedRowText()).toContain("架空の作業 100 番")

    pressInSearch("ArrowDown")

    expect(drawnCount()).toBe(150)
    expect(selectedRowText()).toContain("架空の作業 101 番")
  })

  it("探す語は描いていない行にも当たり、絞り方を替えると100件に戻る", () => {
    renderNav({ sessions: MANY })
    openSwitcher()
    fireEvent.click(screen.getByRole("button", { name: MORE }))

    fireEvent.change(searchBox(), { target: { value: "作業 130 番" } })
    expect(rowTexts()).toEqual([expect.stringContaining("架空の作業 130 番")])

    fireEvent.change(searchBox(), { target: { value: "" } })
    expect(drawnCount()).toBe(100)
  })

  it("開いた直後に選ぶセッションが100件より後ろなら、その行が入る件数から始める", () => {
    renderNav({ sessions: MANY })
    openSwitcher("120-0000")

    expect(selectedRowText()).toContain("架空の作業 121 番")
  })
})

describe("切り替え画面の一覧の、軸と範囲", () => {
  const REPORTS = rpcOutput({
    kind: "listed",
    reports: [
      {
        sessionId: checkedSessionId("7b000000-0000"),
        standing: "listed",
        lastSavedAt: 0,
        taskIds: ["T-9"],
        lastTaskName: "架空のタスクの題",
        lastReportId: checkedReportArchiveId("2026-01-10-090000-tool-1"),
        reportCount: 1,
      },
    ],
  } satisfies SessionReportListing)

  const [CURRENT, YESTERDAY, EARLIER] = SESSIONS
  const TWO_WORKTREES = [
    CURRENT,
    YESTERDAY,
    { ...EARLIER, worktree: "fictional-other", inCurrentWorktree: false },
  ]

  it("軸を替えると群の見出しが替わり、↓ は描く順にたどる", async () => {
    renderNav({ sessions: TWO_WORKTREES }, { answers: { "sessionReport/list": REPORTS } })
    openSwitcher()
    await findSessionRow(/T-9/u)

    fireEvent.click(screen.getByRole("radio", { name: "作業ツリー" }))
    expect(groupLabels()).toEqual(["fictional-tree", "fictional-other"])

    fireEvent.click(screen.getByRole("radio", { name: "タスク" }))
    expect(groupLabels()).toEqual(["T-9 架空のタスクの題", "タスクなし"])
    expect(selectedRowText()).toContain("架空の昨日の作業")
    pressInSearch("ArrowDown")
    expect(selectedRowText()).toContain("架空のいまの作業")
  })

  it("軸を押したあとに行を押して Enter すると、その行へ切り替わる", () => {
    const sent: SentCommand[] = []
    renderNav({ sessions: TWO_WORKTREES }, { spy: (command) => sent.push(command) })
    openSwitcher()
    const axis = screen.getByRole("radio", { name: "作業ツリー" })
    axis.focus()
    fireEvent.click(axis)

    fireEvent.click(rowBody(sessionRow(/架空の古い作業/u)))
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Enter" })

    expect(sent).toEqual([{ procedure: "session.switchSession", sessionId: "c3000000-0000" }])
  })

  it("範囲を「この作業ツリー」にすると、ほかの作業ツリーの行が外れて件数も替わる", () => {
    renderNav({ sessions: TWO_WORKTREES })
    openSwitcher()

    fireEvent.click(screen.getByRole("radio", { name: "この作業ツリー" }))

    expect(rowTexts()).toHaveLength(2)
    expect(screen.getByText("2件")).toBeDefined()
  })
})
