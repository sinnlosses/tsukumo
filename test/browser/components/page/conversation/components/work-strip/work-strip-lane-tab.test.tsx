import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import {
  B_MERGED,
  B_STOPPED_IN_ACCEPT_STALLED,
  BOTH_RUNNING,
} from "../../../../../../fixture/lane-event.ts"
import { stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

function renderStrip(events: readonly SessionEvent[]): HTMLElement {
  putSession(stateAfter(events))
  render(<WorkStrip stepsOpener="popover" />)
  return screen.getByRole("region", { name: /進み具合/ })
}

function tabOf(taskId: string): HTMLElement {
  return screen.getByRole("tab", { name: new RegExp(`^${taskId}、`, "u") })
}

function selectedLane(): string | undefined {
  return screen.getByRole("tab", { selected: true }).getAttribute("aria-label")?.split("、")[0]
}

/** `click` だけでは、面の外の `pointerdown` で「手順」の面が閉じる不具合を検出できない。 */
function press(target: HTMLElement): void {
  act(() => {
    fireEvent.pointerDown(target)
    target.focus()
    fireEvent.click(target)
  })
}

function pressKey(key: string): void {
  act(() => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key })
  })
}

function openSteps(): HTMLElement {
  press(screen.getByRole("button", { name: /^手順/ }))
  return screen.getByRole("region", { name: "依頼の手順" })
}

/** 上段にタブが2つ並ばない幅にする。 */
function narrowUpperRow(): void {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100)
}

function openLaneList(): readonly HTMLElement[] {
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: /^レーンを選ぶ/ }))
  })
  return screen.getAllByRole("menuitemradio")
}

describe("レーンのタブ", () => {
  it("「手順」の面を開いたままタブを押すと、ピルと面とタブが同じレーンに替わり、フォーカスはタブに残る", () => {
    const strip = renderStrip(B_STOPPED_IN_ACCEPT_STALLED)
    const list = openSteps()
    expect(within(list).getByRole("region", { name: "T-a の図" })).toBeTruthy()

    press(tabOf("T-b"))

    expect(selectedLane()).toBe("T-b")
    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe(
      "架空の受け入れで止めた",
    )
    expect(
      within(screen.getByRole("region", { name: "依頼の手順" })).getByRole("region", {
        name: "T-b の図",
      }),
    ).toBeTruthy()
    expect(document.activeElement).toBe(tabOf("T-b"))
  })

  it("←→ で移った時点で選び、端で止まり、Tab で止まるのは選んだタブだけ", () => {
    renderStrip(BOTH_RUNNING)
    const tabStops = (): readonly number[] => screen.getAllByRole("tab").map((tab) => tab.tabIndex)
    expect(tabStops()).toEqual([0, -1])
    act(() => {
      tabOf("T-a").focus()
    })

    pressKey("ArrowLeft")
    expect(selectedLane()).toBe("T-a")
    pressKey("ArrowRight")
    expect(selectedLane()).toBe("T-b")
    expect(document.activeElement).toBe(tabOf("T-b"))
    expect(tabStops()).toEqual([-1, 0])
    pressKey("ArrowRight")
    expect(selectedLane()).toBe("T-b")
  })

  it("下段は、選んだタブが名乗るタブの中身になる", () => {
    renderStrip(BOTH_RUNNING)

    const panel = screen.getByRole("tabpanel", { name: /^T-a、/u })
    expect(panel.textContent).toContain("架空の実装")
    expect(tabOf("T-a").getAttribute("aria-controls")).toBe(panel.id)
  })
})

describe("「ほか」から開く一覧", () => {
  it("収まらないレーンのタブを出さず、隠れたレーンの数と状態を「ほか」が読み上げる", () => {
    narrowUpperRow()
    renderStrip(BOTH_RUNNING)

    expect(screen.getAllByRole("tab")).toEqual([tabOf("T-a")])
    expect(screen.getByRole("button", { name: /^レーンを選ぶ/ }).getAttribute("aria-label")).toBe(
      "レーンを選ぶ（ほかに 1 レーン。動いている 1）",
    )
  })

  it("全部のレーンの行を開始の順に並べ、選ぶとタブがそのレーンに替わる", () => {
    narrowUpperRow()
    renderStrip(BOTH_RUNNING)

    const rows = openLaneList()
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("T-a架空の索引の作り直し"),
      expect.stringContaining("T-b架空の並び順の調整"),
    ])
    expect(rows.map((row) => row.querySelectorAll("[data-row-segment]").length)).toEqual([4, 4])
    expect(rows.map((row) => row.getAttribute("aria-checked"))).toEqual(["true", "false"])
    act(() => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: /T-b/u }))
    })

    expect(screen.getAllByRole("tab")).toEqual([tabOf("T-b")])
  })

  it("選んだレーンのタブが短く、全部が収まって「ほか」が消えたら、フォーカスを選んだタブへ移す", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(180)
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.querySelector("[class*='work-strip-lane-tab-position']") === null ? 60 : 130
    })
    renderStrip(B_MERGED)
    openLaneList()

    const rowB = screen.getByRole("menuitemradio", { name: /T-b/u })
    act(() => {
      rowB.focus()
      fireEvent.click(rowB)
    })

    expect(screen.queryByRole("button", { name: /^レーンを選ぶ/ })).toBeNull()
    expect(document.activeElement).toBe(tabOf("T-b"))
  })

  it("動いているレーンの名札と位置・止めたレーンの止めた事情を出す", () => {
    narrowUpperRow()
    renderStrip(B_STOPPED_IN_ACCEPT_STALLED)
    openLaneList()

    const rowA = screen.getByRole("menuitemradio", { name: /T-a/u })
    const rowB = screen.getByRole("menuitemradio", { name: /T-b/u })

    expect(rowA.textContent).toContain("架空の実装役 T-a")
    expect(rowA.textContent).toMatch(/\d\/\d/u)
    expect(rowB.textContent).toContain("架空の受け入れで止めた")
    expect(rowB.textContent).toContain("応答が止まった")
  })

  it("済んだレーンの行は「マージ済み」を出し、位置を出さない", () => {
    narrowUpperRow()
    renderStrip(B_MERGED)
    openLaneList()

    const row = screen.getByRole("menuitemradio", { name: /T-b/u })

    expect(row.textContent).toContain("マージ済み")
    expect(row.querySelector("[class*='work-strip-lane-row-position']")?.textContent).toBe("")
  })
})
