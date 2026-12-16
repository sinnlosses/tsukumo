import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import type { BackgroundTask } from "../../../../../../../src/shared/session-driver/background-task.ts"
import type { Lane } from "../../../../../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { LANE_PLAN, laneOf } from "../../../../../../fixture/lane.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")
const LANE_C = laneOf("T-c", "wf-c")

const MAIN_PLAN: SessionEvent = {
  kind: "work-plan",
  phases: ["架空の着手", ["架空の作り直し", "架空の並び順の調整", "架空の整理"], "架空のマージ"],
  phaseIds: ["prep", "T-a", "T-b", "T-c", "merge"],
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

const agentsOf = (lane: Lane, count: number): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: Array.from({ length: count }, (_unused, index) => ({
      index,
      agentId: `agent-${lane.taskId}-${String(index)}`,
      label: `架空の実装役${String(index)}`,
      phaseTitle: "impl-1",
      state: "progress" as const,
      startedAt: index,
    })),
  },
})

/** 3本のレーンが実装にいて、最後に動いた T-b が表示中。T-a には帯が2本ある。 */
const THREE_LANES: readonly SessionEvent[] = [
  requestEvent(),
  MAIN_PLAN,
  {
    kind: "background-tasks-changed",
    tasks: [workflowOf(LANE_A), workflowOf(LANE_B), workflowOf(LANE_C)],
  },
  { kind: "lane-started", lane: LANE_A, plan: LANE_PLAN },
  { kind: "lane-started", lane: LANE_B, plan: LANE_PLAN },
  { kind: "lane-started", lane: LANE_C, plan: LANE_PLAN },
  agentsOf(LANE_A, 2),
  agentsOf(LANE_C, 1),
  agentsOf(LANE_B, 1),
]

function openSteps(events: readonly SessionEvent[]): HTMLElement {
  putSession(stateAfter(events))
  render(<WorkStrip stepsOpener="popover" />)
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: /^手順/ }))
  })
  return screen.getByRole("region", { name: "依頼の手順" })
}

const pillLabel = (): string =>
  screen.getByRole("button", { name: /^レーンを選ぶ/ }).getAttribute("aria-label") ?? ""

const press = (target: Element, key: string): void => {
  act(() => {
    fireEvent.keyDown(target, { key })
  })
}

const handName = (list: HTMLElement): string =>
  within(list)
    .getByRole("region", { name: /の手元$/ })
    .getAttribute("aria-label") ?? ""

describe("「手順」の面のキー操作", () => {
  it("開くと面の根にフォーカスがあり、↑↓ で開くレーンとピルが前後へ替わり、端で止まる", () => {
    const list = openSteps(THREE_LANES)

    expect(document.activeElement).toBe(list)
    press(list, "ArrowUp")
    press(list, "ArrowUp")
    press(list, "ArrowUp")
    expect(pillLabel()).toContain("いま T-a")
    press(list, "ArrowDown")
    expect(pillLabel()).toContain("いま T-b")
    expect(within(list).getByRole("region", { name: "T-b の図" })).toBeTruthy()
    press(list, "ArrowDown")
    press(list, "ArrowDown")
    expect(pillLabel()).toContain("いま T-c")
    expect(document.activeElement).toBe(list)
  })

  it("畳んだレーンの行を押して開くと、フォーカスは面の根にあり、続く ↓ で次のレーンが開く", () => {
    const list = openSteps(THREE_LANES)
    const folded = within(list).getByRole("button", { name: /^T-a / })
    folded.focus()

    act(() => {
      fireEvent.click(folded)
    })

    expect(pillLabel()).toContain("いま T-a")
    expect(document.activeElement).toBe(list)
    press(list, "ArrowDown")
    expect(pillLabel()).toContain("いま T-b")
  })

  it("←→ で開いたレーンの手元の持ち主が前後へ替わり、Esc で面が閉じる", () => {
    const list = openSteps(THREE_LANES)
    press(list, "ArrowUp")
    press(list, "ArrowUp")
    press(list, "ArrowUp")
    const before = handName(list)

    press(list, "ArrowLeft")
    const left = handName(list)
    press(list, "ArrowRight")
    const right = handName(list)

    expect(new Set([before, left, right]).size).toBeGreaterThan(1)
    expect(left).not.toBe(right)
    press(list, "Escape")
    expect(screen.queryByRole("region", { name: "依頼の手順" })).toBeNull()
  })

  it("面の外の入力欄にフォーカスがあるときは、↑↓←→ で何も替わらない", () => {
    const list = openSteps(THREE_LANES)
    press(list, "ArrowDown")
    expect(pillLabel()).toContain("いま T-c")
    const input = document.createElement("textarea")
    document.body.append(input)
    input.focus()
    const hand = handName(list)

    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      press(input, key)
    }

    expect(pillLabel()).toContain("いま T-c")
    expect(within(list).getByRole("region", { name: "T-c の図" })).toBeTruthy()
    expect(handName(list)).toBe(hand)
    input.remove()
  })

  it("下の一覧の空けた番号の位置に、レーンの群の1行（本数と決着の数）が出る", () => {
    const list = openSteps(THREE_LANES)

    expect(within(list).getByText("レーン 3 本 · 決着 0")).toBeTruthy()
    expect(within(list).getByText("架空のマージ")).toBeTruthy()
  })

  it("下端の案内の行は、レーンのある依頼で「開くレーン」「エージェント」「閉じる」を持つ", () => {
    const list = openSteps(THREE_LANES)

    const keys = within(list).getByText(/閉じる/).parentElement
    expect(keys?.textContent).toContain("開くレーン")
    expect(keys?.textContent).toContain("エージェント")
  })
})
