import { describe, expect, it } from "vitest"

import {
  type AgentBandGroup,
  bandGroupsOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/band-group.ts"
import type { WorkSegmentState } from "../../../../../../../../src/browser/components/page/conversation/domain/work-segment.ts"
import type { ModelEffortSupport } from "../../../../../../../../src/shared/session/session-event-setting.ts"
import type {
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../../src/shared/session/workflow-run.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

const agent = (index: number, overrides: Partial<WorkflowRunAgent> = {}): WorkflowRunAgent => ({
  index,
  agentId: `agent-${String(index)}`,
  phaseTitle: "架空のフェーズ",
  state: "done",
  steps: [],
  stepCount: 0,
  ...overrides,
})
/** `queuedAt` = `startedAt` = start、終わりは start + duration の済んだエージェント。 */
const finished = (
  index: number,
  start: number,
  duration: number,
  overrides: Partial<WorkflowRunAgent> = {},
): WorkflowRunAgent =>
  agent(index, { queuedAt: start, startedAt: start, durationMs: duration, ...overrides })
const running = (
  index: number,
  start: number,
  overrides: Partial<WorkflowRunAgent> = {},
): WorkflowRunAgent =>
  agent(index, { state: "progress", queuedAt: start, startedAt: start, ...overrides })
const runOf = (agents: readonly WorkflowRunAgent[], ended = false): WorkflowRun => ({
  taskId: checkedTaskId("wf-1"),
  ended,
  phases: [],
  agents,
})

/** フェーズ1つずつの段の並び。`current` より前は済み、`current` は今、後ろはこれから。 */
function groupsOf(
  run: WorkflowRun,
  ids: readonly string[],
  current: number,
  options: {
    readonly unfolded?: readonly string[]
    readonly models?: readonly ModelEffortSupport[]
  } = {},
) {
  return bandGroupsOf({
    run,
    phaseIds: ids,
    stageAt: new Map(ids.map((_, position) => [position, position])),
    planned: ids.map((_, position) => ({
      key: `segment-${String(position)}`,
      state: stateAt(position, current),
    })),
    unfolded: options.unfolded ?? [],
    models: options.models ?? [],
  })
}

function stateAt(position: number, current: number): WorkSegmentState {
  if (position < current) {
    return "done"
  }
  return position === current ? "current" : "upcoming"
}

const rowsOf = (groups: readonly AgentBandGroup[], position: number) =>
  (groups[position]?.bands ?? []).map((band) => [band.index, band.name, band.redo, band.tail.kind])

const IMPLEMENTER = "tsukumo-workflow:implementer"
const ACCEPTOR = "tsukumo-workflow:acceptor"
const FLOW_IDS = ["implement", "accept", "retrospect"]

describe("bandGroupsOf（差し戻し）", () => {
  it("差し戻し1回は受け入れの段の下に回の順で3本積み、直しの頭に戻りの印、受け入れ 1 の末尾に「差し戻し」", () => {
    const run = runOf([
      finished(0, 0, 100, { phaseTitle: "implement", label: "実装", agentType: IMPLEMENTER }),
      finished(1, 100, 50, { phaseTitle: "accept", label: "受け入れ 1", agentType: ACCEPTOR }),
      finished(2, 150, 80, { phaseTitle: "accept", label: "直し 1", agentType: IMPLEMENTER }),
      running(3, 230, { phaseTitle: "accept", label: "受け入れ 2", agentType: ACCEPTOR }),
    ])

    const { groups } = groupsOf(run, FLOW_IDS, 1)

    expect(groups.map((group) => [group.first, group.span])).toEqual([
      [0, 1],
      [1, 1],
    ])
    expect(rowsOf(groups, 1)).toEqual([
      [1, "受け入れ 1", false, "sentBack"],
      [2, "直し 1", true, "done"],
      [3, "受け入れ 2", false, "running"],
    ])
  })

  it("差し戻しの上限（帯5本）は5本とも index の順で、直し2本が戻り、受け入れ 1・2 の末尾が「差し戻し」", () => {
    const run = runOf([
      finished(0, 0, 100, { phaseTitle: "implement", label: "実装", agentType: IMPLEMENTER }),
      finished(1, 100, 10, { phaseTitle: "accept", label: "受け入れ 1", agentType: ACCEPTOR }),
      finished(2, 110, 10, { phaseTitle: "accept", label: "直し 1", agentType: IMPLEMENTER }),
      finished(3, 120, 10, { phaseTitle: "accept", label: "受け入れ 2", agentType: ACCEPTOR }),
      running(4, 130, { phaseTitle: "accept", label: "直し 2", agentType: IMPLEMENTER }),
      agent(5, { phaseTitle: "accept", label: "受け入れ 3", agentType: ACCEPTOR, state: "start" }),
    ])

    const { groups } = groupsOf(run, FLOW_IDS, 1)

    expect(rowsOf(groups, 1)).toEqual([
      [1, "受け入れ 1", false, "sentBack"],
      [2, "直し 1", true, "done"],
      [3, "受け入れ 2", false, "sentBack"],
      [4, "直し 2", true, "running"],
      [5, "受け入れ 3", false, "waiting"],
    ])
    expect(groups[1]).not.toHaveProperty("others")
  })

  it("直しの phaseTitle が実装の段に当たると、直しは実装の群の後ろの行に積まれ、戻りの印も「差し戻し」も付かない", () => {
    const run = runOf([
      finished(0, 0, 100, { phaseTitle: "implement", label: "実装", agentType: IMPLEMENTER }),
      finished(1, 100, 50, { phaseTitle: "accept", label: "受け入れ 1", agentType: ACCEPTOR }),
      running(2, 150, { phaseTitle: "implement", label: "直し 1", agentType: IMPLEMENTER }),
    ])

    const { groups } = groupsOf(run, FLOW_IDS, 1)

    expect(rowsOf(groups, 0)).toEqual([
      [0, "実装", false, "done"],
      [2, "直し 1", false, "running"],
    ])
    expect(rowsOf(groups, 1)).toEqual([[1, "受け入れ 1", false, "done"]])
  })

  it("pstack 流（全員が同じ種類）は、直しも検証 2 も段の頭と同じ種類なので、戻りの印も「差し戻し」も付かない", () => {
    const POTETO = "pstack:poteto-agent"
    const run = runOf([
      finished(0, 0, 10, { phaseTitle: "design", label: "設計", agentType: POTETO }),
      finished(1, 10, 10, { phaseTitle: "implement", label: "実装", agentType: POTETO }),
      finished(2, 20, 10, { phaseTitle: "verify", label: "検証 1", agentType: POTETO }),
      finished(3, 30, 10, { phaseTitle: "verify", label: "直し 1", agentType: POTETO }),
      running(4, 40, { phaseTitle: "verify", label: "検証 2", agentType: POTETO }),
    ])

    const { groups } = groupsOf(run, ["design", "implement", "verify"], 2)
    const bands = groups.flatMap((group) => group.bands)

    expect(bands).toHaveLength(5)
    expect(bands.filter((band) => band.redo || band.tail.kind === "sentBack")).toEqual([])
  })

  it("独自のフェーズ2つが同じ種類で順に回っても、2つ目は段の頭なので戻りにしない", () => {
    const STEP_RUNNER = "tsukumo-workflow:step-runner"
    const run = runOf([
      finished(0, 0, 10, { phaseTitle: "first", agentType: STEP_RUNNER }),
      running(1, 10, { phaseTitle: "second", agentType: STEP_RUNNER }),
    ])

    const { groups } = groupsOf(run, ["first", "second"], 1)
    const bands = groups.flatMap((group) => group.bands)

    expect(bands.filter((band) => band.redo || band.tail.kind === "sentBack")).toEqual([])
  })

  it("general-purpose と種類の無いエージェントは戻りにせず、同じ群の同じ種類も戻りにしない", () => {
    const run = runOf([
      finished(0, 0, 10, { phaseTitle: "a", agentType: "general-purpose" }),
      finished(1, 10, 10, { phaseTitle: "b", agentType: "general-purpose" }),
      finished(2, 20, 10, { phaseTitle: "c" }),
      finished(3, 30, 10, { phaseTitle: "d" }),
      finished(4, 40, 10, { phaseTitle: "d", agentType: "x" }),
      finished(5, 50, 10, { phaseTitle: "d", agentType: "x" }),
    ])

    const { groups } = groupsOf(run, ["a", "b", "c", "d"], 3)
    const bands = groups.flatMap((group) => group.bands)

    expect(bands.filter((band) => band.redo || band.tail.kind === "sentBack")).toEqual([])
  })
})

describe("bandGroupsOf（並列と「ほか n 件」）", () => {
  const parallel = (count: number): WorkflowRun =>
    runOf(
      Array.from({ length: count }, (_unused, index) =>
        index === 1
          ? agent(index, { phaseTitle: "review", state: "error", stopReason: "stalled" })
          : index === count - 1
            ? running(index, 0, { phaseTitle: "review" })
            : finished(index, 0, 1000 * (index + 1), { phaseTitle: "review" }),
      ),
    )

  it("並列3つは今の段の下に index の順で3本積む", () => {
    const { groups } = groupsOf(parallel(3), ["review"], 0)

    expect(groups[0]?.bands.map((band) => [band.index, band.tail])).toEqual([
      [0, { kind: "done", elapsed: "1秒" }],
      [1, { kind: "failed", reason: "stalled" }],
      [2, { kind: "running" }],
    ])
  })

  it("並列7つは走っている・失敗・新しい済みの4本を index の順に並べ、残り3件を状態ごとの数つきの「ほか n 件」にする", () => {
    const { groups } = groupsOf(parallel(7), ["review"], 0)

    expect(groups[0]?.bands.map((band) => band.index)).toEqual([1, 4, 5, 6])
    expect(groups[0]?.others).toEqual({
      count: 3,
      indexes: [0, 2, 3],
      counts: [{ state: "done", count: 3, label: "済み 3" }],
    })
  })

  it("「ほか n 件」を開いた群の鍵があれば7本全部を出す", () => {
    const { groups } = groupsOf(parallel(7), ["review"], 0, { unfolded: ["segment-0"] })

    expect(groups[0]?.key).toBe("segment-0")
    expect(groups[0]?.bands).toHaveLength(7)
    expect(groups[0]).not.toHaveProperty("others")
  })

  it("終わった実行の走っている・待ちのエージェントは止まった帯にする", () => {
    const run = runOf(
      [running(0, 0, { phaseTitle: "review" }), agent(1, { phaseTitle: "review", state: "start" })],
      true,
    )

    const { groups } = groupsOf(run, ["review"], 0)

    expect(groups[0]?.bands.map((band) => [band.state, band.tail.kind])).toEqual([
      ["stopped", "stopped"],
      ["stopped", "stopped"],
    ])
  })
})

describe("bandGroupsOf（群の範囲）", () => {
  const IDS = ["plan", "impl-1", "impl-2", "impl-3", "accept"]

  it("走っている群は今の段まで受け持ち、走っていない群は次の群の手前まで受け持つ", () => {
    const implementing = runOf([
      finished(0, 0, 100, { phaseTitle: "plan" }),
      running(1, 100, { phaseTitle: "impl-1" }),
    ])
    const accepting = runOf([
      finished(0, 0, 100, { phaseTitle: "impl-1" }),
      running(1, 200, { phaseTitle: "accept" }),
    ])

    expect(groupsOf(implementing, IDS, 3).groups.map((group) => [group.first, group.span])).toEqual(
      [
        [0, 1],
        [1, 3],
      ],
    )
    expect(groupsOf(accepting, IDS, 4).groups.map((group) => [group.first, group.span])).toEqual([
      [1, 3],
      [4, 1],
    ])
  })

  it("今の段が無い・範囲の外なら、走っている群は1段", () => {
    const run = runOf([running(0, 0, { phaseTitle: "impl-1" })])

    for (const current of [-1, 0, IDS.length]) {
      expect(groupsOf(run, IDS, current).groups.map((group) => group.span)).toEqual([1])
    }
  })

  it("後ろに群の無い走っていない群は1段", () => {
    const run = runOf([finished(0, 0, 10, { phaseTitle: "impl-1" })])

    expect(groupsOf(run, IDS, 4).groups.map((group) => group.span)).toEqual([1])
  })
})

describe("bandGroupsOf（phaseIds で引けない群）", () => {
  it("引けない群は計画の段の後ろに phaseIndex の順の段を足し、名前は phaseTitle、無ければ「フェーズ n」", () => {
    const run = runOf([
      agent(0, { phaseTitle: "phase 2", phaseIndex: 1 }),
      running(1, 0, { phaseTitle: "phase 1", phaseIndex: 0 }),
      agent(2, { phaseTitle: "", phaseIndex: 2 }),
      agent(3, { phaseTitle: "" }),
      agent(4, { phaseTitle: "implement" }),
    ])

    const { groups, appended } = groupsOf(run, FLOW_IDS, 1)

    expect(appended.map((stage) => [stage.name, stage.state])).toEqual([
      ["phase 1", "current"],
      ["phase 2", "done"],
      ["フェーズ 3", "done"],
      ["フェーズ", "done"],
    ])
    expect(groups.map((group) => [group.first, group.span])).toEqual([
      [0, 1],
      [3, 1],
      [4, 1],
      [5, 1],
      [6, 1],
    ])
    expect(groups.slice(1).map((group) => group.key)).toEqual(appended.map((stage) => stage.key))
  })

  it("計画の段が無ければ、全部の群が足した段になる", () => {
    const run = runOf([agent(0, { phaseTitle: "a" }), agent(1, { phaseTitle: "b" })])

    const { groups, appended } = groupsOf(run, [], -1)

    expect(appended.map((stage) => stage.name)).toEqual(["a", "b"])
    expect(groups.map((group) => [group.first, group.span])).toEqual([
      [0, 1],
      [1, 1],
    ])
  })
})

describe("bandGroupsOf（帯の字）", () => {
  const models: readonly ModelEffortSupport[] = [
    {
      model: "sonnet",
      resolvedModel: "claude-sonnet-5-5",
      displayName: "Sonnet 5.5",
      supportsEffort: true,
      effortLevels: ["high"],
    },
  ]

  it("名札は label、無ければ種類の短い名、種類は全名、モデルは表で引けた表示名・引けない名前のまま・無ければ空", () => {
    const run = runOf([
      agent(0, { phaseTitle: "a", label: "実装", agentType: IMPLEMENTER, model: "sonnet" }),
      agent(1, { phaseTitle: "a", agentType: ACCEPTOR, model: "claude-unknown-1" }),
      agent(2, { phaseTitle: "a" }),
    ])

    const { groups } = groupsOf(run, ["a"], 0, { models })

    expect(groups[0]?.bands.map((band) => [band.name, band.agentType, band.model])).toEqual([
      ["実装", IMPLEMENTER, "Sonnet 5.5"],
      ["acceptor", ACCEPTOR, "claude-unknown-1"],
      ["エージェント 2", undefined, ""],
    ])
  })

  it("済みの末尾は所要（無ければ空）、失敗の末尾は止めた事情（無ければ failed）", () => {
    const run = runOf([
      finished(0, 0, 100_000, { phaseTitle: "a" }),
      agent(1, { phaseTitle: "a" }),
      agent(2, { phaseTitle: "a", state: "error" }),
    ])

    const { groups } = groupsOf(run, ["a"], 0)

    expect(groups[0]?.bands.map((band) => band.tail)).toEqual([
      { kind: "done", elapsed: "1分40秒" },
      { kind: "done", elapsed: "" },
      { kind: "failed", reason: "failed" },
    ])
  })
})
