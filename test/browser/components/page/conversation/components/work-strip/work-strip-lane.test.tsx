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
import { laneOf, laneStartedEvent } from "../../../../../../fixture/lane.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../fixture/tool-use-id.ts"
import { bashStarted, plan, stateAfter } from "../../../../../../fixture/work-strip-event.ts"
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

function click(target: HTMLElement): void {
  act(() => {
    fireEvent.click(target)
  })
}

function openSteps(): HTMLElement {
  click(screen.getByRole("button", { name: /^手順/ }))
  return screen.getByRole("region", { name: "依頼の手順" })
}

/** 面に並ぶ行のタスク ID と、工程表を開いているか。 */
function laneRowsOf(list: HTMLElement): readonly (readonly [string | undefined, boolean])[] {
  return [...list.querySelectorAll<HTMLElement>("[data-lane]")].map((row) => [
    row.dataset["lane"],
    row.dataset["openLane"] === "true",
  ])
}

const expandedStagesOf = (list: HTMLElement): readonly (string | undefined)[] =>
  [...list.querySelectorAll("li[data-stage-key] > button[aria-expanded='true']")].map(
    (button) => button.closest("li")?.dataset["stageKey"],
  )

const LANE_B = laneOf("T-b", "wf-b")

/** 止まった T-b を起こし直し、T-a より後に手順が始まる。 */
const B_RESTARTED: readonly SessionEvent[] = [
  {
    kind: "background-tasks-changed",
    tasks: [
      { taskId: checkedTaskId("wf-a"), kind: "workflow", description: "架空の流れ T-a" },
      { taskId: LANE_B.run, kind: "workflow", description: "架空の流れ T-b" },
    ],
  },
  laneStartedEvent(LANE_B),
  {
    kind: "workflow-progress",
    progress: {
      taskId: LANE_B.run,
      phases: [],
      agents: [
        {
          index: 0,
          agentId: "agent-T-b",
          label: "架空の実装役",
          phaseTitle: "impl-1",
          state: "progress",
          startedAt: 0,
        },
      ],
    },
  },
  {
    kind: "workflow-step-started",
    agentId: "agent-T-b",
    toolUseId: checkedToolUseId("tu-b-again"),
    name: "Read",
    input: {},
    cwd: "/架空/作業",
  },
]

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

  it("「手順」の面は表示中のレーンだけを工程表で開き、別の行を押すとピルごと替わって、並びは変わらない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const laneA = within(list).getByRole("region", { name: "T-a の工程表" })
    expect(within(laneA).getByText("架空の索引の作り直し")).toBeTruthy()
    expect(within(laneA).getByRole("region", { name: /の手元$/ })).toBeTruthy()
    expect(laneRowsOf(list)).toEqual([
      ["T-a", true],
      ["T-b", false],
    ])

    click(within(list).getByRole("button", { name: /^T-b 架空の並び順の調整/ }))

    expect(selectedTabLabel()).toMatch(/^T-b、/u)
    expect(laneRowsOf(list)).toEqual([
      ["T-a", false],
      ["T-b", true],
    ])
    expect(within(list).getAllByRole("region", { name: /の手元$/ })).toHaveLength(1)
  })

  it("全部のレーンが決着していても、押したレーンの工程表を1つだけ開き、その中に担当と手元がある", () => {
    renderStrip(ALL_SETTLED)

    const list = openSteps()
    click(within(list).getByRole("button", { name: /^T-a / }))
    click(within(list).getByRole("button", { name: /^T-b / }))

    expect(laneRowsOf(list)).toEqual([
      ["T-a", false],
      ["T-b", true],
    ])
    const laneB = within(list).getByRole("region", { name: "T-b の工程表" })
    expect(within(laneB).getByRole("region", { name: /の手元$/ })).toBeTruthy()
    expect(screen.queryByRole("tablist")).toBeNull()
  })

  it("手順が後から始まった別のレーンへ追随するが、工程表の行を開いたあとは表示中のレーンに留まる", () => {
    renderStrip(B_STOPPED_IN_ACCEPT)
    const list = openSteps()
    const restartB = (): void => {
      act(() => {
        putSession(stateAfter([...B_STOPPED_IN_ACCEPT, ...B_RESTARTED]))
      })
    }
    restartB()
    expect(selectedTabLabel()).toMatch(/^T-b、/u)

    act(() => {
      putSession(stateAfter(B_STOPPED_IN_ACCEPT))
    })
    expect(selectedTabLabel()).toMatch(/^T-a、/u)
    click(within(list).getByRole("button", { name: /^済み 架空の実装/ }))
    restartB()

    expect(selectedTabLabel()).toMatch(/^T-a、/u)
    expect(expandedStagesOf(list)).toEqual(["segment-1"])
  })

  it("開くレーンが替わると、前のレーンで開いた行は初めの姿に戻る", () => {
    renderStrip(B_STOPPED_IN_ACCEPT)
    const list = openSteps()
    click(within(list).getByRole("button", { name: /^済み 架空の実装/ }))
    expect(expandedStagesOf(list)).toEqual(["segment-1"])

    click(within(list).getByRole("button", { name: /^T-b / }))
    expect(expandedStagesOf(list)).toEqual([])
    click(within(list).getByRole("button", { name: /^T-a / }))

    expect(expandedStagesOf(list)).toEqual([])
  })

  it("止めた事情はピルの下段だけが言い、面の頭は ID と題だけにする", () => {
    const strip = renderStrip(B_STOPPED_IN_ACCEPT_STALLED)

    pickLane("T-b")
    const laneB = within(openSteps()).getByRole("region", { name: "T-b の工程表" })

    expect(strip.querySelector("[class*='work-strip-statement']")?.textContent).toBe(
      "応答が止まった",
    )
    expect(laneB.firstElementChild?.textContent).toBe("T-b架空の並び順の調整")
    expect(laneB.querySelector("[data-stage-state='stopped']")?.textContent).toContain(
      "架空の受け入れ",
    )
  })

  it("レーンの並びの下の1行はメインの工程を言い、手順のある項を押すとその手元が開く", () => {
    renderStrip([
      ...BOTH_RUNNING.slice(0, 1),
      bashStarted("tu-before"),
      ...BOTH_RUNNING.slice(1),
      bashStarted("tu-main"),
    ])

    const line = within(openSteps()).getByRole("region", { name: "メインの工程" })
    expect(within(line).getAllByRole("listitem")).toHaveLength(3)
    expect(line.textContent).toContain("架空の着手")
    expect(line.textContent).toContain("レーン 2本決着 0")
    expect(within(line).queryByRole("region", { name: /の手元$/ })).toBeNull()

    click(within(line).getByRole("button", { name: /レーン 2本/ }))

    expect(within(line).getByRole("region", { name: "レーン 2本 の手元" }).textContent).toContain(
      "tu-main",
    )
  })

  it("「メイン」を選ぶと「メイン」の行の場所にメインの工程表が開き、下の1行は消える", () => {
    renderStrip([...BOTH_RUNNING, requestEvent(), plan(1)])
    const list = openSteps()
    expect(laneRowsOf(list)).toEqual([
      ["メイン", true],
      ["T-a", false],
      ["T-b", false],
    ])
    expect(within(list).queryByRole("region", { name: "メインの工程" })).toBeNull()

    click(within(list).getByRole("button", { name: /^T-a / }))
    expect(laneRowsOf(list)).toEqual([
      ["メイン", false],
      ["T-a", true],
      ["T-b", false],
    ])
    expect(within(list).getByRole("region", { name: "メインの工程" })).toBeTruthy()

    click(within(list).getByRole("button", { name: /^メイン / }))
    expect(within(list).getByRole("region", { name: "メイン の工程表" })).toBeTruthy()
    expect(within(list).queryByRole("region", { name: "メインの工程" })).toBeNull()
  })

  it("開いた面の頭にレーンの数の札を出さない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()

    expect(within(list).queryByText("2 レーン")).toBeNull()
  })

  it("レーンが動いているあいだは、レーンのあとのメインのフェーズを今のフェーズにしない", () => {
    renderStrip(BOTH_RUNNING)

    const list = openSteps()
    const line = within(list).getByRole("region", { name: "メインの工程" })

    expect(
      [...line.querySelectorAll("[data-main-stage]")].map((stage) =>
        stage.getAttribute("data-stage-state"),
      ),
    ).toEqual(["done", "current", "upcoming"])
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
      [...sheet.querySelectorAll("[data-lane]")].map((lane) => lane.getAttribute("data-lane")),
    ).toEqual(expect.arrayContaining(["T-a", "T-b"]))
    const mainLine = within(sheet).getByRole("region", { name: "メインの工程" })
    expect(sheet.querySelectorAll("[class*='-elapsed']")).toHaveLength(1)
    expect(mainLine.querySelectorAll("[class*='-elapsed']")).toHaveLength(1)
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
    expect(within(list).queryByRole("region", { name: /の工程表$/ })).toBeNull()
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
