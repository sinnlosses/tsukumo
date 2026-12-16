import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import type { BackgroundTask } from "../../../../../../../src/shared/session-driver/background-task.ts"
import type { Lane } from "../../../../../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import type {
  WorkflowAgentState,
  WorkflowAgentStopReason,
} from "../../../../../../../src/shared/session/workflow-step.ts"
import { LANE_PLAN, laneOf } from "../../../../../../fixture/lane.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedToolUseId } from "../../../../../../fixture/tool-use-id.ts"
import { bashStarted, plan, stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

const MAIN_PLAN: SessionEvent = {
  kind: "work-plan",
  phases: ["架空の着手", ["架空の索引の作り直し", "架空の並び順の調整"], "架空のマージ"],
  phaseIds: ["prep", "T-a", "T-b", "merge"],
  current: 1,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
}

const workflowOf = (lane: Lane): BackgroundTask => ({
  taskId: lane.run,
  kind: "workflow",
  description: `架空の流れ ${lane.taskId}`,
})

const progressOf = (
  lane: Lane,
  phaseTitle: string,
  state: WorkflowAgentState = "progress",
  stopReason?: WorkflowAgentStopReason,
): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: [
      {
        index: 0,
        agentId: `agent-${lane.taskId}`,
        label: `架空の実装役 ${lane.taskId}`,
        phaseTitle,
        state,
        startedAt: 0,
        ...(stopReason === undefined ? {} : { stopReason }),
      },
    ],
  },
})

const stepStarted = (lane: Lane, id: string): SessionEvent => ({
  kind: "workflow-step-started",
  agentId: `agent-${lane.taskId}`,
  toolUseId: checkedToolUseId(id),
  name: "Read",
  input: { file_path: `/架空/${id}.ts` },
  cwd: `/架空/作業/${lane.taskId}`,
})

/** レーン2本が実装にいて、T-a の手順が後から始まった依頼。 */
const BOTH_RUNNING: readonly SessionEvent[] = [
  requestEvent(),
  MAIN_PLAN,
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A), workflowOf(LANE_B)] },
  { kind: "lane-started", lane: LANE_A, plan: LANE_PLAN },
  { kind: "lane-started", lane: LANE_B, plan: LANE_PLAN },
  progressOf(LANE_A, "impl-1"),
  progressOf(LANE_B, "impl-1"),
  stepStarted(LANE_B, "tu-b"),
  stepStarted(LANE_A, "tu-a"),
]

/** T-b の実行が実装のまま終わった（止めた）依頼。 */
const B_STOPPED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  progressOf(LANE_B, "impl-1", "done"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

const laneReturned = (lane: Lane, step: string): SessionEvent => ({
  kind: "lane-returned",
  lane,
  handback: { kind: "phase-done", position: { kind: "step", step }, summary: "架空のまとめ。" },
})

/** 両方のレーンが実装を済ませて受け入れに進み、T-b の実行が受け入れのまま終わった（止めた）依頼。 */
const B_STOPPED_IN_ACCEPT: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_B, "impl-1"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

/** B_STOPPED_IN_ACCEPT で、T-b のエージェントが応答の止まりで error になった依頼。 */
const B_STOPPED_IN_ACCEPT_STALLED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_B, "impl-1"),
  progressOf(LANE_B, "accept", "error", "stalled"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

/** T-b が送り出しまで進んで実行が終わり、メインの群で済んだ（済んだ）依頼。 */
const B_MERGED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_B, "impl-1"),
  laneReturned(LANE_B, "accept"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
  { ...MAIN_PLAN, finishedInGroup: ["架空の並び順の調整"] },
]

/** 両方のレーンが止まり、メインがマージのフェーズで Bash を走らせている依頼。 */
const ALL_SETTLED: readonly SessionEvent[] = [
  ...B_STOPPED,
  progressOf(LANE_A, "impl-1", "done"),
  { kind: "background-tasks-changed", tasks: [] },
  { ...MAIN_PLAN, current: 2, finishedInGroup: ["架空の索引の作り直し", "架空の並び順の調整"] },
  bashStarted("tu-main"),
]

/** T-b が済み、T-a は送り出しまで進んで実行が終わり（マージ待ち）、メインがそのマージの Bash を走らせている依頼。 */
const A_AWAITING_MERGE: readonly SessionEvent[] = [
  ...B_MERGED,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_A, "accept"),
  { kind: "background-tasks-changed", tasks: [] },
  bashStarted("tu-main"),
]

function renderStrip(events: readonly SessionEvent[]): HTMLElement {
  putSession(stateAfter(events))
  render(<WorkStrip stepsOpener="popover" />)
  return screen.getByRole("region", { name: /進み具合/ })
}

function trigger(): HTMLElement {
  return screen.getByRole("button", { name: /^レーンを選ぶ/ })
}

function pickLane(taskId: string): void {
  act(() => {
    fireEvent.click(trigger())
  })
  act(() => {
    fireEvent.click(screen.getByRole("menuitemradio", { name: new RegExp(taskId, "u") }))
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
  it("レーンの無い依頼にはレーンを選ぶ口を出さない", () => {
    renderStrip([requestEvent(), plan(1)])

    expect(screen.queryByRole("button", { name: /^レーンを選ぶ/ })).toBeNull()
  })

  it("選ぶ前は最も新しく手順が始まったレーンを出し、口はそのタスク ID と、ほかのレーンの横棒を出す", () => {
    renderStrip(BOTH_RUNNING)

    expect(trigger().getAttribute("aria-label")).toBe(
      "レーンを選ぶ（いま T-a、動いている。ほかに 1 レーン。動いている 1）",
    )
    expect(trigger().textContent).toBe("T-a")
    expect(trigger().querySelectorAll("[data-mark='bar']")).toHaveLength(1)
  })

  it("見出しはメインの並列のフェーズでなく、出しているレーンの今のフェーズ", () => {
    const strip = renderStrip(BOTH_RUNNING)

    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("架空の実装")
  })

  it("一覧でほかのレーンを選ぶと、口とプログレスバーがそのレーンに替わる", () => {
    renderStrip(BOTH_RUNNING)

    act(() => {
      fireEvent.click(trigger())
    })
    const rows = screen.getAllByRole("menuitemradio")
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("T-a架空の索引の作り直し"),
      expect.stringContaining("T-b架空の並び順の調整"),
    ])
    act(() => {
      fireEvent.click(rows[1] ?? trigger())
    })

    expect(trigger().getAttribute("aria-label")).toContain("いま T-b")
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

    expect(trigger().getAttribute("aria-label")).toContain("いま T-b")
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

  it("一覧で止めたレーンを選ぶと、今の区間を縁だけの形にし、目安の残りといまの手順の一文を出さない", () => {
    const strip = renderStrip(B_STOPPED_IN_ACCEPT)
    expect(strip.textContent).toMatch(/あと\d+〜\d+分/u)
    expect(strip.querySelector("[data-work-strip-now]")).not.toBeNull()

    pickLane("T-b")

    expect(trigger().getAttribute("aria-label")).toContain("いま T-b、止めた")
    expect(segmentList(strip)?.getAttribute("data-settle")).toBe("stopped")
    expect(segmentStates(strip)).toContain("current")
    expect(strip.textContent).not.toMatch(/あと\d+〜\d+分/u)
    expect(strip.querySelector("[data-work-strip-now]")).toBeNull()
  })

  it("一覧で済んだレーンを選ぶと、全部の区間を済みにし、位置・目安の残り・いまの手順の一文を出さない", () => {
    const strip = renderStrip(B_MERGED)

    pickLane("T-b")

    expect(trigger().getAttribute("aria-label")).toContain("いま T-b、済んだ")
    expect(new Set(segmentStates(strip))).toEqual(new Set(["done"]))
    expect(strip.querySelector("[class*='work-strip-position']")).toBeNull()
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

  it("一覧の行は、動いているレーンの名札と位置・止めたレーンの止めた事情を出す", () => {
    renderStrip(B_STOPPED_IN_ACCEPT_STALLED)
    act(() => {
      fireEvent.click(trigger())
    })

    const rowA = screen.getByRole("menuitemradio", { name: /T-a/u })
    const rowB = screen.getByRole("menuitemradio", { name: /T-b/u })

    expect(rowA.textContent).toContain("架空の実装役 T-a")
    expect(rowA.textContent).toMatch(/\d\/\d/u)
    expect(rowB.textContent).toContain("架空の受け入れで止めた")
    expect(rowB.textContent).toContain("応答が止まった")
  })

  it("一覧の済んだレーンの行は「マージ済み」を出し、位置を出さない", () => {
    renderStrip(B_MERGED)
    act(() => {
      fireEvent.click(trigger())
    })

    const row = screen.getByRole("menuitemradio", { name: /T-b/u })

    expect(row.textContent).toContain("マージ済み")
    expect(row.querySelector("[class*='work-strip-lane-row-position']")?.textContent).toBe("")
  })

  it("一覧の各行は区間の数の小さな下線を持ち、選んだ行だけが末尾のチェックを持つ", () => {
    renderStrip(BOTH_RUNNING)
    act(() => {
      fireEvent.click(trigger())
    })

    const rows = screen.getAllByRole("menuitemradio")

    expect(rows.map((row) => row.querySelectorAll("[data-row-segment]").length)).toEqual([4, 4])
    expect(
      rows.map((row) => row.querySelector("[class*='work-strip-lane-row-title']") !== null),
    ).toEqual([true, true])
    expect(rows.map((row) => row.querySelectorAll("svg").length)).toEqual([1, 0])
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

  it("全部のレーンが決着したら、レーンを選ぶ口を出さず、メインのフェーズといまの手順を出し、「手順」はレーンを畳んで重ねる", () => {
    const strip = renderStrip(ALL_SETTLED)

    expect(screen.queryByRole("button", { name: /^レーンを選ぶ/ })).toBeNull()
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

    expect(trigger().getAttribute("aria-label")).toContain("いま T-a、マージ待ち")
    expect(strip.querySelector("[class*='work-strip-head']")?.textContent).toBe("架空の送り出し")
    expect(strip.querySelector("[data-work-strip-now]")?.textContent).toContain("tu-main")
  })

  it("止まったレーンがあれば、ほかのレーンの印は止めたの四角になり、読み上げが状態ごとの数を言う", () => {
    renderStrip(B_STOPPED)

    expect(trigger().getAttribute("aria-label")).toBe(
      "レーンを選ぶ（いま T-a、動いている。ほかに 1 レーン。止めた 1）",
    )
    expect(trigger().querySelectorAll("[data-mark='square']")).toHaveLength(1)
    expect(trigger().querySelector("[data-mark='dot']")).toBeNull()
  })
})
