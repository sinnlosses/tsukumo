import { describe, expect, it } from "vitest"

import { laneDiagramsOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-diagram.ts"
import type { SelectedWorkflowAgent } from "../../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import type { LaneView } from "../../../../../../../../src/browser/domain/lane-view.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import type { WorkflowRun } from "../../../../../../../../src/shared/session/workflow-run.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

function viewOf(taskId: string, run: string, status: LaneStatus): LaneView {
  return {
    lane: laneOf(taskId, run),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status,
  }
}

function runOf(run: string): WorkflowRun {
  return {
    taskId: checkedTaskId(run),
    ended: false,
    phases: [],
    agents: [
      { index: 0, phaseTitle: "impl-1", steps: [], stepCount: 0, state: "progress", startedAt: 1 },
    ],
  }
}

const NONE: SelectedWorkflowAgent = { kind: "none" }

function diagramsOf(input: {
  readonly views: readonly LaneView[]
  readonly shownRun?: string
  readonly opened?: readonly string[]
  readonly selected?: SelectedWorkflowAgent
  readonly finished?: boolean
}) {
  return laneDiagramsOf({
    views: input.views,
    ...(input.shownRun === undefined ? {} : { shownRun: checkedTaskId(input.shownRun) }),
    workflowRuns: [runOf("wf-a"), runOf("wf-b")],
    unfoldedWorkflowColumns: [],
    openedWorkflowRuns: (input.opened ?? []).map(checkedTaskId),
    selectedWorkflowAgent: input.selected ?? NONE,
    finished: input.finished ?? false,
    models: [],
    now: 100,
    countedUntil: 100,
  }).lanes
}

const kindsOf = (lanes: ReturnType<typeof diagramsOf>): readonly string[] =>
  lanes.map((lane) => lane.view.kind)

describe("laneDiagramsOf の開くレーン", () => {
  it("動いているレーンが2本でも、表示中の1本だけを開く", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "running")],
      shownRun: "wf-a",
      opened: ["wf-b"],
    })

    expect(kindsOf(lanes)).toEqual(["open", "folded"])
  })

  it("止めたレーンを表示しているときは、そのレーンだけを開く", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "stopped")],
      shownRun: "wf-b",
    })

    expect(kindsOf(lanes)).toEqual(["folded", "open"])
  })

  it("全部が決着していて押していなければ、どれも開かない", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "merged"), viewOf("T-b", "wf-b", "stopped")],
    })

    expect(kindsOf(lanes)).toEqual(["folded", "folded"])
  })

  it("全部が決着していて T-b を押したら、T-b だけを開く", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "merged"), viewOf("T-b", "wf-b", "stopped")],
      opened: ["wf-b"],
    })

    expect(kindsOf(lanes)).toEqual(["folded", "open"])
  })
})

describe("laneDiagramsOf の押したときの動きと表示中の印", () => {
  it("表示中のレーンがあれば畳んだ行は pick、無ければ open", () => {
    const views = [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "merged")]

    expect(diagramsOf({ views, shownRun: "wf-a" })[1]?.view).toEqual({
      kind: "folded",
      press: "pick",
    })
    expect(diagramsOf({ views })[1]?.view).toEqual({ kind: "folded", press: "open" })
  })

  it("開いたレーンのうち、ピルに表示中のものだけが shown になる", () => {
    const views = [viewOf("T-a", "wf-a", "merged"), viewOf("T-b", "wf-b", "stopped")]
    const shown = diagramsOf({ views, shownRun: "wf-b" })[1]?.view
    const pressed = diagramsOf({ views, opened: ["wf-b"] })[1]?.view

    expect(shown?.kind === "open" && shown.shown).toBe(true)
    expect(pressed?.kind === "open" && pressed.shown).toBe(false)
  })
})

describe("laneDiagramsOf の段", () => {
  it("開いたレーンの段はレーンのワークプランの名前で、依頼が閉じたらピルと同じく全部済む", () => {
    const views = [viewOf("T-a", "wf-a", "running")]
    const stagesOf = (finished: boolean) => {
      const view = diagramsOf({ views, shownRun: "wf-a", finished })[0]?.view
      return view?.kind === "open" ? view.diagram.stages : []
    }

    expect(stagesOf(false).map((stage) => [stage.name, stage.state])).toEqual([
      ["架空の計画", "done"],
      ["架空の実装", "current"],
      ["架空の受け入れ", "upcoming"],
      ["架空の送り出し", "upcoming"],
    ])
    expect(stagesOf(true).map((stage) => stage.state)).toEqual(["done", "done", "done", "done"])
  })
})

describe("laneDiagramsOf の手元", () => {
  it("選んだ箱が畳んだレーンにあれば、開いたレーンの手元は既定になり、畳んだレーンは手元を持たない", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "running")],
      shownRun: "wf-a",
      selected: { kind: "agent", taskId: checkedTaskId("wf-b"), index: 0 },
    })
    const open = lanes[0]?.view

    expect(open?.kind === "open" && open.hand?.chosen).toBe(false)
    expect(lanes[1]?.view).not.toHaveProperty("hand")
  })

  it("選んだ箱が開いたレーンにあれば、その手元が選ばれ、名札にタスク ID が付く", () => {
    const lanes = diagramsOf({
      views: [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "running")],
      shownRun: "wf-a",
      selected: { kind: "agent", taskId: checkedTaskId("wf-a"), index: 0 },
    })
    const open = lanes[0]?.view

    expect(open?.kind === "open" && open.hand?.chosen).toBe(true)
    expect(open?.kind === "open" && open.hand?.name.startsWith("T-a の ")).toBe(true)
  })
})
