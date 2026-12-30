import { act, fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { SessionOverview } from "../../../../../../src/shared/session/session-overview.ts"
import { checkedLaneTaskId } from "../../../../../fixture/lane.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import {
  putOverviews,
  renderSessionSidebar,
  rowSurfaceAt,
  sidebarRowAt,
} from "../../../../session-sidebar-harness.tsx"

const SELECTED = fakeSessionOverview(1)

const speaking = (
  latestSpeech: string,
  patch: Parameters<typeof fakeSessionOverview>[1] = {},
): SessionOverview => fakeSessionOverview(2, { status: "working", latestSpeech, ...patch })

const spokenRow = (): string => sidebarRowAt(1).textContent

const pointerInto = (): void => {
  fireEvent.pointerEnter(rowSurfaceAt(1))
}
const pointerOut = (): void => {
  fireEvent.pointerLeave(rowSurfaceAt(1), { relatedTarget: document.body })
}
const focusRow = (index: number): void => {
  act(() => {
    rowSurfaceAt(index).focus()
  })
}

describe("サイドバーの一覧を操作しているあいだのセリフ", () => {
  it("ポインタが一覧にあるあいだは差し替えず、離れると最新にする", () => {
    renderSessionSidebar([SELECTED, speaking("架空のセリフA")])
    pointerInto()

    putOverviews([SELECTED, speaking("架空のセリフB")])
    expect(spokenRow()).toContain("架空のセリフA")
    pointerOut()

    expect(spokenRow()).toContain("架空のセリフB")
  })

  it("フォーカスが一覧の中を移っても差し替えず、一覧から外れると最新にする", () => {
    renderSessionSidebar([SELECTED, speaking("架空のセリフA")])
    focusRow(1)
    putOverviews([SELECTED, speaking("架空のセリフB")])
    focusRow(0)
    expect(spokenRow()).toContain("架空のセリフA")

    act(() => {
      rowSurfaceAt(0).blur()
    })

    expect(spokenRow()).toContain("架空のセリフB")
  })

  it.each(["awaiting-answer", "failed"] as const)(
    "ポインタが一覧にあっても、%s への変化とその時点のセリフはすぐに出し、そのあとのセリフは差し替えない",
    (status) => {
      renderSessionSidebar([SELECTED, speaking("架空のセリフA")])
      pointerInto()

      putOverviews([SELECTED, speaking("架空のセリフB", { status })])
      putOverviews([SELECTED, speaking("架空のセリフC", { status })])
      const called = spokenRow()
      putOverviews([SELECTED, speaking("架空のセリフD")])

      expect(called).toContain(status === "failed" ? "失敗" : "架空のセリフB")
      expect(spokenRow()).toContain("架空のセリフB")
    },
  )

  it("フォーカスのあった行が消えると、最新にする", () => {
    const vanishing = fakeSessionOverview(3)
    renderSessionSidebar([SELECTED, speaking("架空のセリフA"), vanishing])
    focusRow(2)

    putOverviews([SELECTED, speaking("架空のセリフB")])

    expect(spokenRow()).toContain("架空のセリフB")
  })

  it("レーンの一言も差し替えない", () => {
    const withLane = (speech: string): SessionOverview =>
      fakeSessionOverview(2, {
        status: "working",
        lanes: [
          { taskId: checkedLaneTaskId("T-a"), title: "架空の索引", seat: 1, position: "", speech },
        ],
      })
    renderSessionSidebar([SELECTED, withLane("架空の一言A")])
    pointerInto()

    putOverviews([SELECTED, withLane("架空の一言B")])
    expect(screen.queryByText("架空の一言A")).not.toBeNull()
    pointerOut()

    expect(screen.queryByText("架空の一言B")).not.toBeNull()
  })
})
