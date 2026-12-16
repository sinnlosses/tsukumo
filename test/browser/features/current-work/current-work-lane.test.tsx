import { fireEvent, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { BackgroundTask } from "../../../../src/shared/session-driver/background-task.ts"
import type { Lane } from "../../../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { renderCurrentWork, workToggle } from "../../../fixture/current-work.tsx"
import { LANE_PLAN, laneOf } from "../../../fixture/lane.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { foldTimed, START } from "../../../fixture/work-strip.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")
const SHELL = {
  taskId: checkedTaskId("bash-1"),
  kind: "shell",
  description: "架空の待ち",
} satisfies BackgroundTask

const workflowOf = (lane: Lane): BackgroundTask => ({
  taskId: lane.run,
  kind: "workflow",
  description: `架空の流れ ${lane.taskId}`,
})

const progressOf = (lane: Lane, startedAt: number): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: [
      {
        index: 0,
        agentId: `agent-${lane.taskId}`,
        label: "架空の実装役",
        phaseTitle: "impl-1",
        state: "progress",
        startedAt,
      },
    ],
  },
})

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

/** T-a・T-b の順に始まり、どちらも実装にいる依頼。T-a の実装役だけが写しに出ている。 */
const TWO_LANES = foldTimed([
  [requestEvent(), START],
  [MAIN_PLAN, START + 1_000],
  [
    {
      kind: "background-tasks-changed",
      tasks: [workflowOf(LANE_A), workflowOf(LANE_B), SHELL],
    },
    START + 1_000,
  ],
  [{ kind: "lane-started", lane: LANE_A, plan: LANE_PLAN }, START + 2_000],
  [{ kind: "lane-started", lane: LANE_B, plan: LANE_PLAN }, START + 4_000],
  [progressOf(LANE_A, START + 3_000), START + 5_000],
])

/** 開いた一覧のレーン（開始の順）。 */
function openLanes(): readonly HTMLElement[] {
  vi.spyOn(Temporal.Now, "instant").mockReturnValue(
    Temporal.Instant.fromEpochMilliseconds(START + 125_000),
  )
  renderCurrentWork(TWO_LANES)
  fireEvent.click(workToggle())
  return screen.getAllByRole("region", { name: /^T-/ })
}

function phaseLines(lane: HTMLElement): readonly string[] {
  return within(lane)
    .getAllByRole("listitem")
    .map((row) =>
      [...row.children]
        .map((part) => part.textContent)
        .filter((text) => text !== "")
        .join(" | "),
    )
}

describe("いまの作業の一覧（レーンのある依頼）", () => {
  it("メインの並びの代わりに、レーンを開始の順に縦に重ね、見出しに題と経過を出す", () => {
    const lanes = openLanes()

    expect(screen.getByText("この依頼のレーン")).toBeTruthy()
    expect(screen.queryByText("この依頼のワークプラン")).toBeNull()
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "T-a 架空の索引の作り直し",
      "T-b 架空の並び順の調整",
    ])
    expect(within(lanes[0] ?? document.body).getByText("2分02秒")).toBeTruthy()
    expect(screen.getAllByRole("img", { name: "動いている" })).toHaveLength(2)
  })

  it("フェーズの行は今のフェーズに走るエージェントの名札と経過を添え、印は済んだ・今・残りで分ける", () => {
    const [laneA = document.body, laneB = document.body] = openLanes()

    expect(phaseLines(laneA)).toEqual([
      "架空の計画",
      "架空の実装 | 架空の実装役 | 2分03秒〜",
      "架空の受け入れ",
      "架空の送り出し",
    ])
    expect(
      within(laneA)
        .getAllByRole("listitem")
        .map((row) => row.dataset["state"]),
    ).toEqual(["done", "current", "upcoming", "upcoming"])
    expect(phaseLines(laneB)[1]).toBe("架空の実装 | 2分01秒〜")
  })

  it("エージェントの載っていない今のフェーズは、前のフェーズから受け持つエージェントの名札を添える", () => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.fromEpochMilliseconds(START + 125_000),
    )
    renderCurrentWork(
      foldTimed([
        [requestEvent(), START],
        [MAIN_PLAN, START + 1_000],
        [{ kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] }, START + 1_000],
        [{ kind: "lane-started", lane: LANE_A, plan: LANE_PLAN }, START + 2_000],
        [progressOf(LANE_A, START + 3_000), START + 5_000],
        [
          {
            kind: "lane-returned",
            lane: LANE_A,
            handback: {
              kind: "phase-done",
              position: { kind: "step", step: "impl-1" },
              summary: "架空のまとめ。",
            },
          },
          START + 65_000,
        ],
      ]),
    )
    fireEvent.click(workToggle())

    expect(phaseLines(screen.getByRole("region", { name: /^T-a/ }))[2]).toBe(
      "架空の受け入れ | 架空の実装役 | 1分00秒〜",
    )
  })

  it("止めたレーンは今のフェーズの所要を実行の終わりで閉じ、済んだレーンは全部のフェーズを済みにする", () => {
    vi.spyOn(Temporal.Now, "instant").mockReturnValue(
      Temporal.Instant.fromEpochMilliseconds(START + 125_000),
    )
    const returned = (step: string): SessionEvent => ({
      kind: "lane-returned",
      lane: LANE_A,
      handback: {
        kind: "phase-done",
        position: { kind: "step", step },
        summary: "架空のまとめ。",
      },
    })
    renderCurrentWork(
      foldTimed([
        [requestEvent(), START],
        [MAIN_PLAN, START + 1_000],
        [
          { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A), workflowOf(LANE_B)] },
          START + 1_000,
        ],
        [{ kind: "lane-started", lane: LANE_A, plan: LANE_PLAN }, START + 2_000],
        [{ kind: "lane-started", lane: LANE_B, plan: LANE_PLAN }, START + 4_000],
        [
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
                  state: "done",
                  startedAt: START + 3_000,
                  durationMs: 30_000,
                },
              ],
            },
          },
          START + 34_000,
        ],
        [returned("impl-1"), START + 35_000],
        [returned("accept"), START + 36_000],
        [{ kind: "background-tasks-changed", tasks: [] }, START + 40_000],
        [{ ...MAIN_PLAN, finishedInGroup: ["架空の索引の作り直し"] }, START + 41_000],
      ]),
    )
    fireEvent.click(workToggle())

    const laneA = screen.getByRole("region", { name: /^T-a/ })
    const laneB = screen.getByRole("region", { name: /^T-b/ })
    expect(
      within(laneA)
        .getAllByRole("listitem")
        .map((row) => row.dataset["state"]),
    ).toEqual(["done", "done", "done", "done"])
    expect(within(laneB).getByRole("img", { name: "止めた" })).toBeTruthy()
    expect(phaseLines(laneB)[1]).toBe("架空の実装 | 29秒")
    expect(within(laneB).getAllByRole("listitem")[1]?.dataset["state"]).toBe("stopped")
  })

  it("レーンの実行はバックグラウンドタスクの一覧に重ねて出さない", () => {
    openLanes()

    expect(screen.getByText(/架空の待ち/)).toBeTruthy()
    expect(screen.queryByText(/架空の流れ/)).toBeNull()
  })
})
