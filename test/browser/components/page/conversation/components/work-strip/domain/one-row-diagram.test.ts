import { describe, expect, it } from "vitest"

import {
  type OneRowDiagram,
  oneRowDiagramOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/one-row-diagram.ts"
import type { PhaseRecap } from "../../../../../../../../src/browser/components/page/conversation/domain/phase-recap.ts"
import type {
  WorkSegmentState,
  WorkStripSegment,
} from "../../../../../../../../src/browser/components/page/conversation/domain/work-segment.ts"
import type { TurnStep } from "../../../../../../../../src/browser/domain/turn-step.ts"
import type { DelegatedRange } from "../../../../../../../../src/shared/session/work-plan.ts"
import type {
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../../src/shared/session/workflow-run.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

/** フェーズ1つ（id と名前）。 */
type PlanPhase = readonly [id: string, name: string]

/** ワークプランの要素の並びの区間と `phaseIds`。`current` より前の区間は済み、`current` は今、後ろはこれから。 */
function planOf(
  entries: readonly (PlanPhase | readonly PlanPhase[])[],
  current: number,
): { readonly segments: readonly WorkStripSegment[]; readonly phaseIds: readonly string[] } {
  const grouped = entries.map((entry) => (isPhase(entry) ? [entry] : entry))
  const phaseIds = grouped.flat().map(([id]) => id)
  const segments = grouped.map((members, position): WorkStripSegment => {
    const state = stateAt(position, current)
    const before = grouped.slice(0, position).flat().length
    return {
      key: `segment-${String(position)}`,
      state,
      label: "",
      phases: members.map(([id, name], offset) => ({
        index: before + offset,
        name,
        mark: "",
        state,
        skipped: false,
        recapKey: id,
      })),
      spanName: "",
      parallelLabel: "",
    }
  })
  return { segments, phaseIds }
}

function isPhase(entry: PlanPhase | readonly PlanPhase[]): entry is PlanPhase {
  return typeof entry[0] === "string"
}

function stateAt(position: number, current: number): WorkSegmentState {
  if (position < current) {
    return "done"
  }
  return position === current ? "current" : "upcoming"
}

const recapsOf = (seconds: Readonly<Record<string, number | undefined>>) =>
  new Map(
    Object.entries(seconds).map(([id, value]): [string, PhaseRecap] => [
      id,
      {
        duration:
          value === undefined ? { kind: "unknown" } : { kind: "known", milliseconds: value * 1000 },
        summary: "",
      },
    ]),
  )

const agent = (index: number, overrides: Partial<WorkflowRunAgent> = {}): WorkflowRunAgent => ({
  index,
  agentId: `agent-${String(index)}`,
  phaseTitle: "架空のフェーズ",
  state: "done",
  steps: [],
  stepCount: 0,
  ...overrides,
})
const running = (index: number, phaseTitle: string): WorkflowRunAgent =>
  agent(index, { phaseTitle, state: "progress", queuedAt: 0, startedAt: 0 })
const runOf = (agents: readonly WorkflowRunAgent[]): WorkflowRun => ({
  taskId: checkedTaskId("wf-1"),
  ended: false,
  phases: [],
  agents,
})

function step(id: string, phaseIndexes?: readonly number[], nested = false): TurnStep {
  return {
    toolUseId: id,
    name: "Bash",
    input: {},
    nested,
    startedAt: { kind: "stamped", at: 0 },
    status: { kind: "done", finishedAt: { kind: "stamped", at: 10 } },
    backgroundEnd: { kind: "foreground" },
    phase:
      phaseIndexes === undefined
        ? { kind: "none" }
        : {
            kind: "phase",
            indexes: phaseIndexes,
            count: 5,
            name: "架空のフェーズ",
            range: { kind: "none" },
          },
  }
}

function diagramOf(input: {
  readonly plan: ReturnType<typeof planOf>
  readonly run: WorkflowRun
  readonly recaps?: ReadonlyMap<string, PhaseRecap>
  readonly finished?: boolean
  readonly main?: { readonly range: DelegatedRange; readonly steps: readonly TurnStep[] }
}): OneRowDiagram {
  return oneRowDiagramOf({
    run: input.run,
    segments: input.plan.segments,
    recaps: input.recaps ?? new Map(),
    phaseIds: input.plan.phaseIds,
    finished: input.finished ?? false,
    ...(input.main === undefined ? {} : { main: input.main }),
    unfolded: [],
    models: [],
  })
}

const mainGroupsOf = (diagram: OneRowDiagram) =>
  diagram.groups.flatMap((group) =>
    group.kind === "main" ? [[group.first, group.span, group.steps.length] as const] : [],
  )

/** 入力のエージェントが帯か「ほか n 件」にちょうど1回ずつ残らない、または範囲の重なる群の組があれば、その言い分。 */
function brokenRulesOf(run: WorkflowRun, diagram: OneRowDiagram): readonly string[] {
  const shown = diagram.groups.flatMap((group) =>
    group.kind === "agents"
      ? [...group.bands.map((band) => band.index), ...(group.others?.indexes ?? [])]
      : [],
  )
  const miscounted = run.agents
    .filter((each) => shown.filter((index) => index === each.index).length !== 1)
    .map((each) => `エージェント ${String(each.index)} が1回でない`)
  const overlapping = diagram.groups.flatMap((left, position) =>
    diagram.groups
      .slice(position + 1)
      .filter(
        (right) => left.first < right.first + right.span && right.first < left.first + left.span,
      )
      .map((right) => `段 ${String(left.first)} と段 ${String(right.first)} の群が重なる`),
  )
  return [...miscounted, ...overlapping]
}

const FLOW: readonly (PlanPhase | readonly PlanPhase[])[] = [
  ["claim", "着手"],
  ["impl-1", "実装 1"],
  ["impl-2", "実装 2"],
  ["impl-3", "実装 3"],
  ["merge", "マージ"],
]

describe("oneRowDiagramOf（段）", () => {
  it("段は区間と1対1で名前はワークプランの名前。並列の区間は1つの段で名前を「・」でつなぎ、所要は最も長いメンバーの所要", () => {
    const plan = planOf(
      [
        ["implement", "実装"],
        [
          ["review", "レビュー"],
          ["test", "テスト"],
        ],
        ["merge", "マージ"],
      ],
      1,
    )
    const run = runOf([
      agent(0, { phaseTitle: "implement" }),
      running(1, "review"),
      running(2, "test"),
    ])

    const diagram = diagramOf({
      plan,
      run,
      recaps: recapsOf({ implement: 100, review: 30, test: 50 }),
    })

    expect(diagram.stages.map((stage) => [stage.name, stage.state, stage.duration])).toEqual([
      ["実装", "done", "1分40秒"],
      ["レビュー・テスト", "current", "50秒〜"],
      ["マージ", "upcoming", ""],
    ])
    expect(
      diagram.groups.map((group) =>
        group.kind === "agents" ? [group.first, group.bands.map((band) => band.index)] : [],
      ),
    ).toEqual([
      [0, [0]],
      [1, [1, 2]],
    ])
  })

  it("並列の区間のメンバーが1つでも測れなければ、その段の所要は空", () => {
    const plan = planOf(
      [
        [
          ["review", "レビュー"],
          ["test", "テスト"],
        ],
      ],
      0,
    )

    const diagram = diagramOf({ plan, run: runOf([]), recaps: recapsOf({ review: 30 }) })

    expect(diagram.stages[0]?.duration).toBe("")
  })

  it("ワークプランが無い（区間がフェーズを持たない）ときは、全部の群が群の段になる", () => {
    const whole: WorkStripSegment = {
      key: "whole",
      state: "current",
      label: "",
      phases: [],
      spanName: "",
      parallelLabel: "",
    }

    const diagram = oneRowDiagramOf({
      run: runOf([agent(0, { phaseTitle: "a" }), running(1, "")]),
      segments: [whole],
      recaps: new Map(),
      phaseIds: [],
      finished: false,
      unfolded: [],
      models: [],
    })

    expect(diagram.stages.map((stage) => [stage.name, stage.state, stage.duration])).toEqual([
      ["a", "done", ""],
      ["フェーズ", "current", ""],
    ])
  })
})

describe("oneRowDiagramOf（済んだ段の畳み）", () => {
  const SIX: readonly PlanPhase[] = [
    ["p1", "一"],
    ["p2", "二"],
    ["p3", "三"],
    ["p4", "四"],
    ["p5", "五"],
    ["p6", "六"],
  ]
  const measured = recapsOf({ p1: 10, p2: 20, p3: 30, p4: 40 })

  it("済んだ段が3つなら畳まず、4つなら数と所要の計を持つ", () => {
    const three = diagramOf({ plan: planOf(SIX, 3), run: runOf([]), recaps: measured })
    const four = diagramOf({ plan: planOf(SIX, 4), run: runOf([]), recaps: measured })

    expect(three).not.toHaveProperty("doneFold")
    expect(four.doneFold).toEqual({ count: 4, total: "1分40秒" })
  })

  it("測れない段を含めば計は空、依頼が済んだ姿なら畳まない", () => {
    const unmeasured = diagramOf({
      plan: planOf(SIX, 4),
      run: runOf([]),
      recaps: recapsOf({ p1: 10, p2: 20, p3: undefined, p4: 40 }),
    })
    const closed = diagramOf({ plan: planOf(SIX, 4), run: runOf([]), finished: true })

    expect(unmeasured.doneFold).toEqual({ count: 4, total: "" })
    expect(closed).not.toHaveProperty("doneFold")
  })
})

describe("oneRowDiagramOf（「メイン」の群）", () => {
  const implementing = runOf([running(0, "impl-1")])
  const claimSteps = [
    step("before"),
    step("claim-a", [0]),
    step("claim-inner", [0], true),
    step("claim-b", [0]),
  ]

  it.each([
    ["none", { kind: "none" }, 2, []],
    ["pending（first 1）", { kind: "pending", first: 1 }, 1, [[0, 1, 2]]],
    [
      "range（first 1・count 3）",
      { kind: "range", first: 1, count: 3 },
      2,
      [
        [0, 1, 2],
        [4, 1, 0],
      ],
    ],
    ["range が全部の段", { kind: "range", first: 0, count: 5 }, 2, []],
  ] as const)("委譲が %s のとき", (_, range, current, expected) => {
    const diagram = diagramOf({
      plan: planOf(FLOW, current),
      run: implementing,
      main: { range, steps: claimSteps },
    })

    expect(mainGroupsOf(diagram)).toEqual(expected)
    expect(brokenRulesOf(implementing, diagram)).toEqual([])
  })

  it("範囲の前に2段あれば、2段を受け持つ1つの群にし、手順はその2段で始まったメインの手順", () => {
    const plan = planOf(
      [
        ["plan", "計画"],
        ["claim", "着手"],
        ["impl-1", "実装"],
        ["merge", "マージ"],
      ],
      2,
    )

    const diagram = diagramOf({
      plan,
      run: implementing,
      main: {
        range: { kind: "range", first: 2, count: 1 },
        steps: [step("plan-a", [0]), step("claim-a", [1]), step("impl", [2])],
      },
    })

    expect(mainGroupsOf(diagram)).toEqual([
      [0, 2, 2],
      [3, 1, 0],
    ])
  })

  it("着手の段の手順は、その段で始まったメインの手順だけで、サブエージェントの中とワークプランの前の手順は入らない", () => {
    const diagram = diagramOf({
      plan: planOf(FLOW, 1),
      run: implementing,
      main: { range: { kind: "pending", first: 1 }, steps: claimSteps },
    })
    const [claim] = diagram.groups

    expect(claim?.kind === "main" && claim.steps.map((each) => each.toolUseId)).toEqual([
      "claim-a",
      "claim-b",
    ])
  })

  it("main を渡さない図（レーンの図）には置かない", () => {
    expect(mainGroupsOf(diagramOf({ plan: planOf(FLOW, 2), run: implementing }))).toEqual([])
  })

  it("走っている群がマージの段まで伸びたら、マージの段に「メイン」の群を置かない", () => {
    const plan = planOf(
      [
        ["claim", "着手"],
        ["impl-1", "実装"],
        ["merge", "マージ"],
      ],
      2,
    )

    const diagram = diagramOf({
      plan,
      run: implementing,
      main: { range: { kind: "range", first: 1, count: 1 }, steps: [] },
    })

    expect(diagram.groups.map((group) => [group.kind, group.first, group.span])).toEqual([
      ["main", 0, 1],
      ["agents", 1, 2],
    ])
  })
})

describe("oneRowDiagramOf（帯の漏れと重なり）", () => {
  const plan = planOf(FLOW, 3)
  const run = runOf([
    agent(0, { phaseTitle: "impl-1" }),
    ...Array.from({ length: 7 }, (_unused, offset) => agent(offset + 1, { phaseTitle: "impl-2" })),
    running(8, "impl-3"),
    agent(9, { phaseTitle: "架空の引けないフェーズ", phaseIndex: 3 }),
  ])
  const diagram = diagramOf({
    plan,
    run,
    main: { range: { kind: "range", first: 1, count: 3 }, steps: [] },
  })

  it("入力のエージェントは全部、どれかの帯か「ほか n 件」にちょうど1回ずつ残り、どの2つの群も範囲が重ならない", () => {
    expect(brokenRulesOf(run, diagram)).toEqual([])
  })

  it("エージェントを1つ落とした図は、漏れとして見つかる", () => {
    const dropped: OneRowDiagram = {
      ...diagram,
      groups: diagram.groups.map((group) =>
        group.kind === "agents" && group.first === 1
          ? { ...group, bands: group.bands.slice(1) }
          : group,
      ),
    }

    expect(brokenRulesOf(run, dropped)).toEqual(["エージェント 0 が1回でない"])
  })
})
