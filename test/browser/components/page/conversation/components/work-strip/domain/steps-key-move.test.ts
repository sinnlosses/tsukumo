import { describe, expect, it } from "vitest"

import type {
  AgentBand,
  AgentBandGroup,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/band-group.ts"
import { laneDiagramsOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-diagram.ts"
import type {
  BandGroup,
  MainBandGroup,
  OneRowDiagram,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/one-row-diagram.ts"
import {
  type StepsKey,
  stepsKeyHintOf,
  stepsKeyMoveOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/steps-key-move.ts"
import type { WorkStripDiagrams } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/work-strip-step-list.ts"
import type {
  WorkflowAgentHand,
  WorkflowHandOwner,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/workflow-agent-hand.ts"
import type { LaneView } from "../../../../../../../../src/browser/domain/lane-view.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

function viewOf(taskId: string, run: string): LaneView {
  return {
    lane: laneOf(taskId, run),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status: "running",
  }
}

const VIEWS = [viewOf("T-a", "wf-a"), viewOf("T-b", "wf-b"), viewOf("T-c", "wf-c")]

function lanesOf(shownRun?: string): WorkStripDiagrams {
  return {
    kind: "lanes",
    ...laneDiagramsOf({
      views: VIEWS,
      ...(shownRun === undefined ? {} : { shownRun: checkedTaskId(shownRun) }),
      workflowRuns: [],
      unfoldedWorkflowColumns: [],
      openedWorkflowRuns: [],
      selectedWorkflowAgent: { kind: "none" },
      finished: false,
      models: [],
      now: 100,
      countedUntil: 100,
    }),
  }
}

const bandOf = (index: number): AgentBand => ({
  index,
  state: "running",
  name: `架空の${String(index)}`,
  model: "",
  redo: false,
  tail: { kind: "running" },
})

const agentsOf = (first: number, indexes: readonly number[], others = false): AgentBandGroup => ({
  kind: "agents",
  key: `g${String(first)}`,
  first,
  span: 1,
  bands: indexes.map(bandOf),
  ...(others ? { others: { count: 2, indexes: [90, 91], counts: [] } } : {}),
})

const mainOf = (first: number, pressable: boolean): MainBandGroup => ({
  kind: "main",
  first,
  span: 1,
  steps: pressable
    ? [
        {
          toolUseId: "tu",
          name: "Read",
          input: {},
          nested: false,
          startedAt: { kind: "stamped", at: 0 },
          status: { kind: "running" },
          backgroundEnd: { kind: "foreground" },
          phase: { kind: "none" },
        },
      ]
    : [],
})

const diagramOf = (groups: readonly BandGroup[]): OneRowDiagram => ({ stages: [], groups })

const handOf = (owner: WorkflowHandOwner, chosen: boolean): WorkflowAgentHand => ({
  owner,
  chosen,
  state: "running",
  name: "架空",
  kind: "架空",
  model: "",
  total: 0,
  steps: [],
})

const GROUPS = [agentsOf(0, [0, 1]), mainOf(1, true), mainOf(2, false), agentsOf(3, [5], true)]

function runsOf(hand?: WorkflowAgentHand): WorkStripDiagrams {
  return {
    kind: "runs",
    workflows: [
      {
        taskId: checkedTaskId("wf-a"),
        name: "架空",
        view: {
          kind: "open",
          diagram: diagramOf(GROUPS),
          position: "",
          ...(hand === undefined ? {} : { hand }),
        },
      },
    ],
  }
}

const agent = (index: number): WorkflowHandOwner => ({ kind: "agent", index })

describe("stepsKeyMoveOf の↑↓", () => {
  const taskIdOf = (move: ReturnType<typeof stepsKeyMoveOf>): string | undefined =>
    move.kind === "lane" ? move.taskId : undefined

  it.each([
    ["真ん中から↑は前のレーン", "wf-b", "up", "T-a"],
    ["真ん中から↓は後のレーン", "wf-b", "down", "T-c"],
  ] as const)("%s", (_name, shown, key, expected) => {
    expect(taskIdOf(stepsKeyMoveOf(lanesOf(shown), key))).toBe(expected)
  })

  it.each([
    ["先頭の↑", "wf-a", "up"],
    ["末尾の↓", "wf-c", "down"],
  ] as const)("%s は端で止まる", (_name, shown, key) => {
    expect(stepsKeyMoveOf(lanesOf(shown), key)).toEqual({ kind: "stay" })
  })

  it("全部のレーンが決着して表示中が無い面と、レーンの無い依頼は受けない", () => {
    expect(stepsKeyMoveOf(lanesOf(undefined), "down")).toEqual({ kind: "ignored" })
    expect(stepsKeyMoveOf(runsOf(), "up")).toEqual({ kind: "ignored" })
  })
})

describe("stepsKeyMoveOf の←→", () => {
  const move = (hand: WorkflowAgentHand | undefined, key: StepsKey): unknown =>
    stepsKeyMoveOf(runsOf(hand), key)
  const run = checkedTaskId("wf-a")

  it("帯、押せる「メイン」、次の群の帯の順に移り、押せない「メイン」と畳んだ帯を飛ばす", () => {
    expect(move(handOf(agent(0), true), "right")).toEqual({ kind: "agent", run, index: 1 })
    expect(move(handOf(agent(1), true), "right")).toEqual({ kind: "main", run, first: 1 })
    expect(move(handOf({ kind: "main", first: 1 }, true), "right")).toEqual({
      kind: "agent",
      run,
      index: 5,
    })
    expect(move(handOf(agent(5), true), "left")).toEqual({ kind: "main", run, first: 1 })
  })

  it("両端で止まる", () => {
    expect(move(handOf(agent(0), true), "left")).toEqual({ kind: "stay" })
    expect(move(handOf(agent(5), true), "right")).toEqual({ kind: "stay" })
  })

  it("手元が無ければ→は先頭、←は末尾", () => {
    expect(move(undefined, "right")).toEqual({ kind: "agent", run, index: 0 })
    expect(move(undefined, "left")).toEqual({ kind: "agent", run, index: 5 })
  })

  it("開いた図が2つあるときは選んだ図を対象にする", () => {
    const first = runsOf(handOf(agent(0), false))
    const second = runsOf(handOf(agent(0), true))
    if (first.kind !== "runs" || second.kind !== "runs") {
      throw new Error("架空の図の組み立てを誤った")
    }
    const [other] = second.workflows
    if (other === undefined) {
      throw new Error("架空の図が無い")
    }
    const both: WorkStripDiagrams = {
      kind: "runs",
      workflows: [...first.workflows, { ...other, taskId: checkedTaskId("wf-b") }],
    }

    expect(stepsKeyMoveOf(both, "right")).toEqual({
      kind: "agent",
      run: checkedTaskId("wf-b"),
      index: 1,
    })
  })

  it("開いた図が無いか並びが空なら受けない", () => {
    expect(stepsKeyMoveOf({ kind: "runs", workflows: [] }, "right")).toEqual({ kind: "ignored" })
    expect(stepsKeyMoveOf(lanesOf("wf-a"), "right")).toEqual({ kind: "ignored" })
  })
})

describe("stepsKeyHintOf", () => {
  const keysOf = (diagrams: WorkStripDiagrams): readonly string[] =>
    stepsKeyHintOf(diagrams).map((hint) => hint.label)

  it("場面ごとに項を出し分け、Esc はいつも出す", () => {
    expect(keysOf(lanesOf("wf-b"))).toEqual(["開くレーン", "閉じる"])
    expect(keysOf(runsOf())).toEqual(["エージェント", "閉じる"])
    expect(keysOf(lanesOf(undefined))).toEqual(["閉じる"])
    expect(keysOf({ kind: "runs", workflows: [] })).toEqual(["閉じる"])
  })

  it("項の有無は↑↓←→が ignored かどうかと食い違わない", () => {
    const empty: WorkStripDiagrams = { kind: "runs", workflows: [] }
    const scenes = [lanesOf("wf-b"), lanesOf(undefined), runsOf(), empty]
    for (const scene of scenes) {
      const labels = keysOf(scene)
      expect(labels.includes("開くレーン")).toBe(stepsKeyMoveOf(scene, "up").kind !== "ignored")
      expect(labels.includes("エージェント")).toBe(stepsKeyMoveOf(scene, "left").kind !== "ignored")
    }
  })
})
