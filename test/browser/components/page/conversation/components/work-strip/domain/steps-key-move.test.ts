import { describe, expect, it } from "vitest"

import type {
  AgentBand,
  AgentBandGroup,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/band-group.ts"
import { laneDiagramsOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-diagram.ts"
import type { OneRowDiagram } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/one-row-diagram.ts"
import type {
  ProcessSheet,
  SheetStage,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts"
import {
  type StepsKey,
  stepsKeyHintOf,
  stepsKeyMoveOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/steps-key-move.ts"
import type { WorkStripDiagrams } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/work-strip-step-list.ts"
import type { WorkflowAgentHand } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/workflow-agent-hand.ts"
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
  run: checkedTaskId("wf-a"),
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

const DIAGRAM: OneRowDiagram = {
  stages: [],
  groups: [agentsOf(0, [0, 1]), agentsOf(3, [5], true)],
}

const handOf = (index: number, chosen: boolean): WorkflowAgentHand => ({
  owner: { kind: "agent", index },
  chosen,
  state: "running",
  name: "架空",
  kind: "架空",
  model: "",
  total: 0,
  steps: [],
})

/** 渡した手元の数だけ先頭から図を開いた、レーンのある依頼の面。 */
function openLanesOf(...hands: readonly (WorkflowAgentHand | undefined)[]): WorkStripDiagrams {
  const diagrams = lanesOf()
  return diagrams.kind === "lanes"
    ? {
        ...diagrams,
        lanes: diagrams.lanes.map((lane, position) => {
          const hand = hands[position]
          return position < hands.length
            ? {
                ...lane,
                view: {
                  kind: "open",
                  diagram: DIAGRAM,
                  shown: false,
                  ...(hand === undefined ? {} : { hand }),
                },
              }
            : lane
        }),
      }
    : diagrams
}

const EMPTY_SHEET: WorkStripDiagrams = {
  kind: "sheet",
  sheet: { planned: false, stages: [], outside: [] },
}

/** 工程表の行。`disclosure` を渡さなければ、中身の無い開けない行。 */
const stageOf = (key: string, disclosure?: "closed" | "opened" | "pinned"): SheetStage => ({
  key,
  name: key,
  state: disclosure === "pinned" ? "current" : "done",
  duration: "",
  by: "",
  ...(disclosure === undefined ? {} : { body: { disclosure, summary: "", crew: [] } }),
})

const sheetOf = (
  stages: readonly SheetStage[],
  rest: Partial<ProcessSheet> = {},
): WorkStripDiagrams => ({
  kind: "sheet",
  sheet: { planned: true, stages, outside: [], ...rest },
})

const fold = (count: number): Partial<ProcessSheet> => ({ doneFold: { count, total: "" } })
const stage = (key: string, unfoldsDone = false) => ({ kind: "stage", key, unfoldsDone })

describe("stepsKeyMoveOf の↑↓（工程表）", () => {
  const running = [stageOf("a", "closed"), stageOf("b", "closed"), stageOf("今", "pinned")]
  const upcoming = stageOf("後")
  const done = [stageOf("a", "closed"), stageOf("b"), stageOf("c", "closed")]

  it.each([
    ["今の行で↑は1つ前の行", sheetOf(running), "up", stage("b")],
    [
      "移る先が畳みの中なら、畳みを開いて最後の済みの行",
      sheetOf(running, fold(2)),
      "up",
      stage("b", true),
    ],
    [
      "中身の無い行は飛ばす",
      sheetOf([stageOf("a", "closed"), stageOf("b"), stageOf("今", "pinned")]),
      "up",
      stage("a"),
    ],
    [
      "開いた行から今の行へ戻ると、開いた行を閉じる",
      sheetOf([stageOf("a", "closed"), stageOf("b", "opened"), stageOf("今", "pinned")]),
      "down",
      { kind: "home" },
    ],
    [
      "先頭の↑は端で止まる",
      sheetOf([stageOf("a", "opened"), stageOf("今", "pinned")]),
      "up",
      { kind: "stay" },
    ],
    [
      "これからの行しか無い↓は端で止まる",
      sheetOf([...running, upcoming]),
      "down",
      { kind: "stay" },
    ],
    [
      "ワークプランの外の作業中の行は飛ばす",
      sheetOf(running, { outside: [stageOf("外の今", "pinned"), stageOf("外", "closed")] }),
      "down",
      stage("外"),
    ],
    ["完了した姿の↓は最初の行", sheetOf(done), "down", stage("a")],
    ["完了した姿の↑は最後の行", sheetOf(done), "up", stage("c")],
    [
      "今の行のほかに開ける行が無ければ受けない",
      sheetOf([stageOf("今", "pinned"), upcoming]),
      "up",
      { kind: "ignored" },
    ],
  ] as const)("%s", (_name, diagrams, key, expected) => {
    expect(stepsKeyMoveOf(diagrams, key)).toEqual(expected)
  })

  it("案内の ↑↓ は、受けるときだけ「フェーズ」と出す。←→ は面で受けない", () => {
    const labelsOf = (diagrams: WorkStripDiagrams) =>
      stepsKeyHintOf(diagrams).map((hint) => hint.label)

    expect(labelsOf(sheetOf(running))).toEqual(["フェーズ", "閉じる"])
    expect(labelsOf(sheetOf([stageOf("今", "pinned")]))).toEqual(["閉じる"])
    expect(stepsKeyMoveOf(sheetOf(running), "left")).toEqual({ kind: "ignored" })
  })
})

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

  it("全部のレーンが決着して表示中が無い面と、開ける行の無い工程表は受けない", () => {
    expect(stepsKeyMoveOf(lanesOf(undefined), "down")).toEqual({ kind: "ignored" })
    expect(stepsKeyMoveOf(EMPTY_SHEET, "up")).toEqual({ kind: "ignored" })
  })
})

describe("stepsKeyMoveOf の←→", () => {
  const move = (hand: WorkflowAgentHand | undefined, key: StepsKey): unknown =>
    stepsKeyMoveOf(openLanesOf(hand), key)
  const run = checkedTaskId("wf-a")

  it("帯の順に群をまたいで移り、畳んだ帯を飛ばす", () => {
    expect(move(handOf(0, true), "right")).toEqual({ kind: "agent", run, index: 1 })
    expect(move(handOf(1, true), "right")).toEqual({ kind: "agent", run, index: 5 })
    expect(move(handOf(5, true), "left")).toEqual({ kind: "agent", run, index: 1 })
  })

  it("両端で止まる", () => {
    expect(move(handOf(0, true), "left")).toEqual({ kind: "stay" })
    expect(move(handOf(5, true), "right")).toEqual({ kind: "stay" })
  })

  it("手元が無ければ→は先頭、←は末尾", () => {
    expect(move(undefined, "right")).toEqual({ kind: "agent", run, index: 0 })
    expect(move(undefined, "left")).toEqual({ kind: "agent", run, index: 5 })
  })

  it("開いた図が2つあるときは選んだ図を対象にする", () => {
    const both = openLanesOf(handOf(0, false), handOf(0, true))

    expect(stepsKeyMoveOf(both, "right")).toEqual({
      kind: "agent",
      run: checkedTaskId("wf-b"),
      index: 1,
    })
  })

  it("帯の無い図と工程表は受けない", () => {
    expect(stepsKeyMoveOf(EMPTY_SHEET, "right")).toEqual({ kind: "ignored" })
    expect(stepsKeyMoveOf(lanesOf("wf-a"), "right")).toEqual({ kind: "ignored" })
  })
})

describe("stepsKeyHintOf", () => {
  const keysOf = (diagrams: WorkStripDiagrams): readonly string[] =>
    stepsKeyHintOf(diagrams).map((hint) => hint.label)

  it("場面ごとに項を出し分け、Esc はいつも出す", () => {
    expect(keysOf(lanesOf("wf-b"))).toEqual(["開くレーン", "閉じる"])
    expect(keysOf(openLanesOf(undefined))).toEqual(["エージェント", "閉じる"])
    expect(keysOf(lanesOf(undefined))).toEqual(["閉じる"])
    expect(keysOf(EMPTY_SHEET)).toEqual(["閉じる"])
  })

  it("項の有無は↑↓←→が ignored かどうかと食い違わない", () => {
    const scenes = [lanesOf("wf-b"), lanesOf(undefined), openLanesOf(undefined), EMPTY_SHEET]
    for (const scene of scenes) {
      const labels = keysOf(scene)
      expect(labels.includes("開くレーン")).toBe(stepsKeyMoveOf(scene, "up").kind !== "ignored")
      expect(labels.includes("エージェント")).toBe(stepsKeyMoveOf(scene, "left").kind !== "ignored")
    }
  })
})
