import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import {
  A_AWAITING_MERGE,
  ALL_SETTLED,
  B_MERGED,
  B_STOPPED,
  B_STOPPED_IN_ACCEPT,
  B_STOPPED_IN_ACCEPT_STALLED,
  BOTH_RUNNING,
} from "../../../../../../fixture/lane-event.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { plan, stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

function renderStrip(events: readonly SessionEvent[]): HTMLElement {
  putSession(stateAfter(events))
  render(<WorkStrip stepsOpener="popover" />)
  return screen.getByRole("region", { name: /進み具合/ })
}

function selectedTabLabel(): string {
  return screen.getByRole("tab", { selected: true }).getAttribute("aria-label") ?? ""
}

function pickLane(taskId: string): void {
  act(() => {
    fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${taskId}、`, "u") }))
  })
}

function segmentList(strip: HTMLElement): HTMLElement | null {
  return strip.querySelector("[data-segment-state]")?.closest("ol") ?? null
}

function segmentStates(strip: HTMLElement): readonly (string | null)[] {
  return [...strip.querySelectorAll("[data-segment-state]")].map((segment) =>
    segment.getAttribute("data-segment-state"),
  )
}

function openSteps(): HTMLElement {
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: /^手順/ }))
  })
  return screen.getByRole("region", { name: "依頼の手順" })
}

describe("WorkStrip のレーン", () => {
  it("レーンの無い依頼にはタブを出さない", () => {
    renderStrip([requestEvent(), plan(1)])

    expect(screen.queryByRole("tablist")).toBeNull()
  })

  it("選ぶ前は最も新しく手順が始まったレーンのタブを選んでいて、位置はそのタブが持ち、右の数には出さない", () => {
    const strip = renderStrip(BOTH_RUNNING)

    expect(selectedTabLabel()).toBe("T-a、動いている、2/4、架空の索引の作り直し")
    expect(strip.querySelector("[class*='work-strip-position']")).toBeNull()
  })

  it("見出しはメインの並列のフェーズでなく、出しているレーンの今のフェーズ", () => {
    const strip = renderStrip(BOTH_RUNNING)

    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("架空の実装")
  })

  it("「手順」の詳細はレーンを開始の順に並べ、表示中の1本だけを開いてほかは1行に畳む", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const laneA = within(list).getByRole("region", { name: "T-a の図" })
    expect(within(laneA).getByText("架空の索引の作り直し")).toBeTruthy()
    expect(within(list).queryByRole("region", { name: "T-b の図" })).toBeNull()
    const folded = within(list).getByRole("button", { name: /^T-b 架空の並び順の調整/ })
    expect(laneA.compareDocumentPosition(folded) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("手元は開いたレーンの図の中に1つだけある", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const laneA = within(list).getByRole("region", { name: "T-a の図" })

    expect(within(list).getAllByRole("region", { name: /の手元$/ })).toHaveLength(1)
    expect(within(laneA).getByRole("region", { name: /の手元$/ })).toBeTruthy()
  })

  it("全部のレーンが決着していても、押したレーンの図を開き、その中に手元がある", () => {
    renderStrip(ALL_SETTLED)

    const list = openSteps()
    act(() => {
      fireEvent.click(within(list).getByRole("button", { name: /^T-b 架空の並び順の調整/ }))
    })

    const laneB = within(list).getByRole("region", { name: "T-b の図" })
    expect(within(list).queryByRole("region", { name: "T-a の図" })).toBeNull()
    expect(within(laneB).getByRole("region", { name: /の手元$/ })).toBeTruthy()
    expect(within(laneB).queryByText("ピルに表示中")).toBeNull()
  })

  it("畳んだレーンの行は区間の下線を持ち、押すとピルの表示がそのレーンに替わって図が移り、並びは替わらない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const rowB = within(list).getByRole("button", { name: /^T-b 架空の並び順の調整/ })
    expect(list.querySelectorAll("[data-lane='T-b'] [data-row-segment]")).toHaveLength(4)
    act(() => {
      fireEvent.click(rowB)
    })

    expect(selectedTabLabel()).toMatch(/^T-b、/u)
    const laneB = within(list).getByRole("region", { name: "T-b の図" })
    expect(within(list).queryByRole("region", { name: "T-a の図" })).toBeNull()
    const rowA = within(list).getByRole("button", { name: /^T-a 架空の索引の作り直し/ })
    expect(rowA.compareDocumentPosition(laneB) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole("region", { name: "依頼の手順" })).toBeTruthy()
  })

  it("開いたレーンの見出しは「ピルに表示中」と位置を出し、止めたレーンは止めた事情を出す", () => {
    renderStrip(B_STOPPED_IN_ACCEPT_STALLED)

    pickLane("T-b")
    const list = openSteps()
    const laneB = within(list).getByRole("region", { name: "T-b の図" })

    expect(within(laneB).getByText("ピルに表示中")).toBeTruthy()
    expect(within(laneB).getAllByText("応答が止まった").length).toBeGreaterThan(0)
    expect(laneB.textContent).toMatch(/\d\/\d/)
  })

  it("開いた面の頭にレーンの数の札を出さない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()

    expect(within(list).queryByText("2 レーン")).toBeNull()
  })

  it("レーンが動いているあいだは、レーンのあとのメインのフェーズを今のフェーズにしない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const merge = within(list).getByText("架空のマージ").closest("li")
    const prep = within(list).getByText("架空の着手").closest("li")

    expect(merge?.getAttribute("aria-current")).toBeNull()
    expect(prep?.getAttribute("aria-current")).toBeNull()
  })

  it("狭い画面の「手順」の口は山形だけにし、板の頭にレーンの数を出す", () => {
    putSession(stateAfter(BOTH_RUNNING))
    render(<WorkStrip stepsOpener="sheet" />)

    const toggle = screen.getByRole("button", { name: "手順" })
    expect(toggle.textContent).toBe("")
    act(() => {
      fireEvent.click(toggle)
    })

    const sheet = screen.getByRole("dialog", { name: "依頼の手順" })
    expect(within(sheet).getByText("2 レーン")).toBeTruthy()
    expect(
      within(sheet)
        .getAllByRole("region")
        .map((lane) => lane.getAttribute("aria-label")),
    ).toEqual(expect.arrayContaining(["T-a 架空の索引の作り直し", "T-b 架空の並び順の調整"]))
  })

  it("止めたレーンを選ぶと、今の区間を縁だけの形にし、目安の残りといまの手順の一文を出さない", () => {
    const strip = renderStrip(B_STOPPED_IN_ACCEPT)
    expect(strip.textContent).toMatch(/あと\d+〜\d+分/u)
    expect(strip.querySelector("[data-work-strip-now]")).not.toBeNull()

    pickLane("T-b")

    expect(selectedTabLabel()).toMatch(/^T-b、止めた、/u)
    expect(segmentList(strip)?.getAttribute("data-settle")).toBe("stopped")
    expect(segmentStates(strip)).toContain("current")
    expect(strip.textContent).not.toMatch(/あと\d+〜\d+分/u)
    expect(strip.querySelector("[data-work-strip-now]")).toBeNull()
  })

  it("済んだレーンを選ぶと、全部の区間を済みにし、位置・目安の残り・いまの手順の一文を出さない", () => {
    const strip = renderStrip(B_MERGED)

    pickLane("T-b")

    expect(selectedTabLabel()).toBe("T-b、済んだ、架空の並び順の調整")
    expect(new Set(segmentStates(strip))).toEqual(new Set(["done"]))
    expect(strip.textContent).not.toMatch(/あと\d+〜\d+分/u)
    expect(strip.querySelector("[data-work-strip-now]")).toBeNull()
    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("マージ済み")
    expect(strip.querySelector("[class*='work-strip-statement']")?.textContent ?? "").toBe("")
    expect(strip.querySelector("[class*='work-strip-rule']")).toBeNull()
  })

  it("止めたレーンを選ぶと、見出しは「<フェーズの名前>で止めた」で、一文は止めた事情", () => {
    const strip = renderStrip(B_STOPPED_IN_ACCEPT_STALLED)

    pickLane("T-b")

    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe(
      "架空の受け入れで止めた",
    )
    expect(strip.querySelector("[class*='work-strip-statement']")?.textContent).toBe(
      "応答が止まった",
    )
  })

  it("止めた事情が無い止めたレーンは、見出しだけで一文も縦線も出ない", () => {
    const strip = renderStrip(B_STOPPED)

    pickLane("T-b")

    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe(
      "架空の実装で止めた",
    )
    expect(strip.querySelector("[class*='work-strip-statement']")?.textContent ?? "").toBe("")
    expect(strip.querySelector("[class*='work-strip-rule']")).toBeNull()
  })

  it("全部のレーンが決着したら、タブを出さず、メインのフェーズといまの手順を出し、「手順」はレーンを畳んで重ねる", () => {
    const strip = renderStrip(ALL_SETTLED)

    expect(screen.queryByRole("tablist")).toBeNull()
    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("架空のマージ")
    expect(segmentList(strip)?.hasAttribute("data-settle")).toBe(false)
    expect(strip.querySelector("[data-work-strip-now]")?.textContent).toContain("tu-main")

    const list = openSteps()
    expect(within(list).queryByRole("region", { name: /^T-. の図$/ })).toBeNull()
    expect(
      within(list).getByRole("button", { name: "T-a 架空の索引の作り直し、止めた" }),
    ).toBeTruthy()
    expect(
      within(list).getByRole("button", { name: "T-b 架空の並び順の調整、止めた" }),
    ).toBeTruthy()
  })

  it("マージ待ちのレーンを出しているあいだ、いまの手順の一文はメインの手順を言う", () => {
    const strip = renderStrip(A_AWAITING_MERGE)

    expect(selectedTabLabel()).toMatch(/^T-a、マージ待ち、/u)
    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("架空の送り出し")
    expect(strip.querySelector("[data-work-strip-now]")?.textContent).toContain("tu-main")
  })

  it.each([
    ["動いている", BOTH_RUNNING, ["dot", "bar"]],
    ["止めた", B_STOPPED, ["dot", "square"]],
  ])("選んだタブの印は状態の点で、ほかのレーンが%sなら %3$s になる", (_name, events, marks) => {
    renderStrip(events)

    expect(
      screen
        .getAllByRole("tab")
        .map((tab) => tab.querySelector("[data-mark]")?.getAttribute("data-mark")),
    ).toEqual(marks)
  })
})
