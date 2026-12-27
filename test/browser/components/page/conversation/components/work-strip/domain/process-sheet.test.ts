import { describe, expect, it } from "vitest"

import {
  type ProcessSheet,
  processSheetOf,
  type SheetOpening,
  type SheetStage,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts"
import type { PhaseRecap } from "../../../../../../../../src/browser/components/page/conversation/domain/phase-recap.ts"
import type { TurnStep } from "../../../../../../../../src/browser/domain/turn-step.ts"
import { currentWorkStepGroups } from "../../../../../../../../src/browser/features/current-work/current-work-step.ts"
import type {
  LatestWorkPlan,
  WorkPlanEntry,
} from "../../../../../../../../src/shared/session/work-plan.ts"
import { workSegmentsOf } from "../../../../../../../../src/shared/session/work-segment.ts"
import type { WorkStripResult } from "../../../../../../../../src/shared/session/work-strip-status.ts"
import type {
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../../src/shared/session/workflow-run.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../../fixture/tool-use-id.ts"

const NOW = 1_000_000

/** フェーズの id は名前と同じにする。 */
function planOf(
  phases: readonly WorkPlanEntry[],
  current: number,
  skippedPhases: readonly string[] = [],
): LatestWorkPlan {
  return {
    kind: "planned",
    phases,
    phaseIds: phases.flat(),
    current,
    finishedInGroup: [],
    phaseSummary: "",
    delegatedRange: { kind: "none" },
    skippedPhases,
    awaitingSummary: { kind: "none" },
  }
}

const numbered = (count: number): readonly string[] =>
  Array.from({ length: count }, (_unused, index) => `p${String(index)}`)

const agent = (
  index: number,
  phaseTitle: string,
  overrides: Partial<WorkflowRunAgent> = {},
): WorkflowRunAgent => ({
  index,
  agentId: `agent-${String(index)}`,
  label: `役${String(index)}`,
  phaseTitle,
  state: "done",
  queuedAt: 0,
  startedAt: 0,
  durationMs: 1000,
  steps: [],
  stepCount: 0,
  ...overrides,
})
const RUNNING = { state: "progress", durationMs: undefined } satisfies Partial<WorkflowRunAgent>

const runOf = (id: string, agents: readonly WorkflowRunAgent[], ended = false): WorkflowRun => ({
  taskId: checkedTaskId(id),
  ended,
  phases: [],
  agents,
})

/** `phaseIndexes` のフェーズで始まったメインの手順。空なら、どのフェーズでもない。 */
const step = (id: string, phaseIndexes: readonly number[], failed = false): TurnStep => ({
  toolUseId: id,
  name: "Bash",
  input: {},
  nested: false,
  startedAt: { kind: "stamped", at: 0 },
  status: failed
    ? {
        kind: "failed",
        finishedAt: { kind: "stamped", at: 10 },
        output: { head: "架空の失敗", omittedLength: 0 },
      }
    : { kind: "done", finishedAt: { kind: "stamped", at: 10 } },
  backgroundEnd: { kind: "foreground" },
  phase:
    phaseIndexes.length === 0
      ? { kind: "none" }
      : {
          kind: "phase",
          indexes: phaseIndexes,
          count: 5,
          name: phaseIndexes.join(),
          range: { kind: "none" },
        },
})

type SheetInput = {
  readonly plan: LatestWorkPlan
  readonly result?: WorkStripResult
  readonly runs?: readonly WorkflowRun[]
  readonly steps?: readonly TurnStep[]
  /** 1フェーズの所要（秒）か、フェーズの名前で引く表。渡さなければどのフェーズも測れない。 */
  readonly seconds?: number | Readonly<Record<string, number>>
  readonly opening?: Partial<SheetOpening>
}

function segmentsOf(input: SheetInput) {
  const result = input.result ?? "working"
  return workSegmentsOf(input.plan, {
    asking: result === "awaiting-answer",
    finished: result === "done",
  }).segments
}

function sheetOf(input: SheetInput): ProcessSheet {
  const segments = segmentsOf(input)
  const { seconds = {} } = input
  const recaps = new Map(
    segments.flatMap((segment) =>
      segment.phases.flatMap((phase): readonly (readonly [string, PhaseRecap])[] => {
        const measured = typeof seconds === "number" ? seconds : seconds[phase.name]
        return measured === undefined
          ? []
          : [
              [
                phase.recapKey,
                { duration: { kind: "known", milliseconds: measured * 1000 }, summary: "" },
              ],
            ]
      }),
    ),
  )
  return processSheetOf({
    segments,
    result: input.result ?? "working",
    recaps,
    groups: currentWorkStepGroups(input.steps ?? []),
    runs: input.runs ?? [],
    phaseIds: input.plan.kind === "planned" ? input.plan.phaseIds : [],
    models: [],
    now: NOW,
    opening: {
      doneExpanded: false,
      stage: { kind: "untouched" },
      unfolded: [],
      landsOnFailure: false,
      ...input.opening,
    },
  })
}

const crewIndexesOf = (stages: readonly SheetStage[]) =>
  stages.map((stage) => stage.body?.crew.map((band) => band.index) ?? [])
const disclosuresOf = (sheet: ProcessSheet) =>
  sheet.stages.flatMap((stage) =>
    stage.body === undefined || stage.body.disclosure === "closed"
      ? []
      : [[stage.key, stage.body.disclosure]],
  )
const mainStepKeysOf = (stage?: SheetStage) => {
  const hand = stage?.body?.hand
  return hand?.kind === "main"
    ? hand.groups.flatMap((group) => group.steps.map((each) => each.key))
    : []
}

/** p0…p4 のどのフェーズにもメインの手順が1件ずつある、始まった行。 */
const oneStepEach = (count: number) =>
  numbered(count).map((_name, index) => step(`tu-${String(index)}`, [index]))

describe("processSheetOf の行と畳み", () => {
  it("行はピルの区間と同じ並びと鍵で、済んだ6つを畳み、今の行だけが開く", () => {
    const input = { plan: planOf(numbered(13), 6), steps: oneStepEach(7), seconds: 10 }

    const sheet = sheetOf(input)

    expect(sheet.stages.map((stage) => stage.key)).toEqual(
      segmentsOf(input).map((segment) => segment.key),
    )
    expect(sheet.stages).toHaveLength(13)
    expect(sheet.doneFold).toEqual({ count: 6, total: "1分00秒" })
    expect(disclosuresOf(sheet)).toEqual([["segment-6", "pinned"]])
  })

  it("先頭の済みが3つなら畳まず、4つなら畳み、測れないフェーズがあれば計は空", () => {
    expect(sheetOf({ plan: planOf(numbered(6), 3) })).not.toHaveProperty("doneFold")
    expect(sheetOf({ plan: planOf(numbered(6), 4) }).doneFold).toEqual({ count: 4, total: "" })
  })

  it("並列のフェーズは行1つで、手順に始まったメンバーの名前の小見出しが付く。飛ばしたフェーズは skipped", () => {
    const sheet = sheetOf({
      plan: planOf(["調べ", ["左", "右"], "送り"], 1, ["調べ"]),
      steps: [step("tu-left", [1]), step("tu-both", [1, 2])],
    })
    const hand = sheet.stages[1]?.body?.hand

    expect(sheet.stages.map((stage) => [stage.name, stage.state])).toEqual([
      ["調べ", "skipped"],
      ["左・右", "current"],
      ["送り", "upcoming"],
    ])
    expect(hand?.kind === "main" && hand.groups.map((group) => group.heading)).toEqual([
      { kind: "phase", spanName: "", label: "左", phaseIndexes: [1] },
      { kind: "none" },
    ])
  })

  it.each([
    ["stopped", "stopped", "10秒"],
    ["failed", "failed", "10秒"],
    ["awaiting-answer", "asking", "10秒〜"],
    ["working", "current", "10秒〜"],
  ] as const)("結果が %s の今の行は %s で開いたまま", (result, state, duration) => {
    const sheet = sheetOf({ plan: planOf(numbered(3), 1), result, seconds: 10 })

    expect(sheet.stages.map((stage) => stage.state)).toEqual(["done", state, "upcoming"])
    expect(sheet.stages[1]).toMatchObject({ duration, body: { disclosure: "pinned" } })
  })

  it("並列の行の名前はメンバーを「・」でつなぎ、所要は最も長いメンバーのもの。1つでも測れなければ空", () => {
    const plan = planOf([["レビュー", "テスト"], "送り"], 0)
    const first = (seconds: Readonly<Record<string, number>>) =>
      sheetOf({ plan, seconds }).stages[0]

    expect(first({ レビュー: 30, テスト: 50 })).toMatchObject({
      name: "レビュー・テスト",
      duration: "50秒〜",
    })
    expect(first({ レビュー: 30 })?.duration).toBe("")
  })

  it("完了した依頼は全行が済みで、畳みも開いた行も無い", () => {
    const sheet = sheetOf({
      plan: planOf(numbered(6), 5),
      result: "done",
      steps: oneStepEach(6),
    })

    expect(new Set(sheet.stages.map((stage) => stage.state))).toEqual(new Set(["done"]))
    expect(sheet).not.toHaveProperty("doneFold")
    expect(disclosuresOf(sheet)).toEqual([])
  })
})

describe("processSheetOf の開く行", () => {
  const openedAt = (current: number, key: string, steps = oneStepEach(6)) =>
    sheetOf({
      plan: planOf(numbered(6), current),
      steps,
      opening: { stage: { kind: "stage", key } },
    })

  it("済みが3つのときに開いた行は、4つ目が済んでも開いたままで、畳まない", () => {
    const sheet = openedAt(4, "segment-1")

    expect(sheet).not.toHaveProperty("doneFold")
    expect(disclosuresOf(sheet)).toEqual([
      ["segment-1", "opened"],
      ["segment-4", "pinned"],
    ])
  })

  it("開いた行が今の行に変われば今の行の1つだけが開き、中身の無い行は開かず畳みも解かない", () => {
    expect(disclosuresOf(openedAt(2, "segment-2"))).toEqual([["segment-2", "pinned"]])

    const empty = openedAt(4, "segment-1", [])
    expect(disclosuresOf(empty)).toEqual([["segment-4", "pinned"]])
    expect(empty.doneFold?.count).toBe(4)
  })
})

describe("processSheetOf の担当", () => {
  it("受け持つ範囲の始まった最後の行だけが担当を持ち、範囲のほかの行は名札だけ", () => {
    const sheet = sheetOf({
      plan: planOf(["計画", "一", "二", "三", "受け入れ"], 2),
      runs: [
        runOf("wf-1", [
          agent(0, "一"),
          agent(1, "受け入れ", { state: "start", startedAt: undefined, durationMs: undefined }),
        ]),
      ],
    })

    expect(crewIndexesOf(sheet.stages)).toEqual([[], [], [0], [], [1]])
    expect(sheet.stages.map((stage) => stage.by)).toEqual(["", "役0", "役0", "役0", "役1"])
  })

  it("担当の名札が行の名前と同じなら、名札を空にする", () => {
    const sheet = sheetOf({
      plan: planOf(["計画", "実装"], 1),
      runs: [runOf("wf-1", [agent(0, "実装", { ...RUNNING, label: "実装" })])],
    })

    expect(sheet.stages[1]).toMatchObject({ by: "", body: { crew: [{ name: "実装" }] } })
  })

  it("同じ行の2本の実行は実行の順に続き、6件以上は並びで新しい4件と「ほか n 件」になる", () => {
    const runs = [
      runOf(
        "wf-1",
        [0, 1, 2, 3].map((index) => agent(index, "実装")),
        true,
      ),
      runOf("wf-2", [agent(0, "実装"), agent(1, "実装", RUNNING)]),
    ]
    const plan = planOf(["実装", "送り"], 0)
    const bodyOf = (unfolded: readonly string[]) =>
      sheetOf({ plan, runs, opening: { unfolded } }).stages[0]?.body

    expect(bodyOf([])?.crew.map((band) => [band.run, band.index])).toEqual([
      ["wf-1", 2],
      ["wf-1", 3],
      ["wf-2", 0],
      ["wf-2", 1],
    ])
    expect(bodyOf([])?.others).toEqual({
      count: 2,
      counts: [{ state: "done", count: 2, label: "済み 2" }],
    })
    expect(bodyOf(["segment-0"])?.crew).toHaveLength(6)
  })

  it("フェーズに結べない群は計画の外の行にだけ入り、実行が違っても同じフェーズなら1行", () => {
    const sheet = sheetOf({
      plan: planOf(["実装"], 0),
      runs: [
        runOf("wf-1", [agent(0, "架空の外", { phaseIndex: 0 })], true),
        runOf("wf-2", [agent(0, "架空の外", { ...RUNNING, phaseIndex: 0 })]),
      ],
    })

    expect(crewIndexesOf(sheet.stages)).toEqual([[]])
    expect(sheet.outside).toHaveLength(1)
    expect(sheet.outside[0]).toMatchObject({
      name: "架空の外",
      state: "current",
      body: { disclosure: "pinned", crew: [{ run: "wf-1" }, { run: "wf-2" }] },
    })
  })

  it("差し戻したバッジは済みのまま「差し戻し」、やり直しに戻りの印。失敗の状態は失敗だけ", () => {
    const round = (index: number, phase: string, type: string, start: number) =>
      agent(index, phase, { agentType: type, queuedAt: start, startedAt: start, durationMs: 10 })
    const sheet = sheetOf({
      plan: planOf(["実装", "受け入れ"], 1),
      runs: [
        runOf("wf-1", [
          round(0, "実装", "架空:実装役", 0),
          round(1, "受け入れ", "架空:受け入れ役", 10),
          round(2, "受け入れ", "架空:実装役", 20),
          {
            ...round(3, "受け入れ", "架空:受け入れ役", 30),
            state: "error",
            stopReason: "stalled",
          },
        ]),
      ],
    })

    expect(
      sheet.stages[1]?.body?.crew.map((band) => [band.state, band.redo, band.tail.kind]),
    ).toEqual([
      ["done", false, "sentBack"],
      ["done", true, "done"],
      ["failed", false, "failed"],
    ])
  })
})

describe("processSheetOf の手元", () => {
  const steps = [1, 2, 3, 4, 5, 6].map((n) => step(`tu-${String(n)}`, [1]))

  it("メインの手順は新しい4件を古い順に並べ、総数を持ち、鍵を渡すと全部を出す", () => {
    const plan = planOf(["計画", "実装"], 1)

    const folded = sheetOf({ plan, steps }).stages[1]
    expect(mainStepKeysOf(folded)).toEqual(["tu-3", "tu-4", "tu-5", "tu-6"])
    expect(folded?.body?.hand).toMatchObject({ total: 6, rest: { kind: "folded" } })

    const key = folded?.body?.hand?.key ?? ""
    const expanded = sheetOf({ plan, steps, opening: { expandedHand: key } }).stages[1]
    expect(mainStepKeysOf(expanded)).toEqual(steps.map((each) => each.toolUseId))
    expect(expanded?.body?.hand?.rest).toEqual({ kind: "none" })
  })

  it("手元が2つ出ていても、鍵の合う手元だけが全部を出す", () => {
    const sheet = sheetOf({
      plan: planOf(["計画", "実装"], 1),
      steps: [...[1, 2, 3, 4, 5].map((n) => step(`plan-${String(n)}`, [0])), ...steps],
      opening: { stage: { kind: "stage", key: "segment-0" }, expandedHand: "main-segment-0" },
    })

    expect(sheet.stages.map((stage) => mainStepKeysOf(stage).length)).toEqual([5, 4])
  })

  it("エージェントの手元は走っているもので、選ぶとそのエージェントに替わる。残っていない古い手順は数で言う", () => {
    const plan = planOf(["実装"], 0)
    const agentSteps = Array.from({ length: 20 }, (_unused, index) => ({
      toolUseId: checkedToolUseId(`agent-tu-${String(index)}`),
      name: "Read",
      input: {},
      cwd: "/架空/作業",
      startedAt: index,
      finishedAt: index + 1,
      failed: false,
    }))
    const runs = [
      runOf("wf-1", [
        agent(0, "実装", { ...RUNNING, steps: agentSteps, stepCount: 23 }),
        agent(1, "実装"),
      ]),
    ]
    const handOf = (opening: Partial<SheetOpening>) =>
      sheetOf({ plan, runs, opening }).stages[0]?.body?.hand

    const initial = handOf({})
    expect(initial).toMatchObject({
      owner: { run: "wf-1", index: 0 },
      total: 23,
      rest: { kind: "folded" },
    })
    expect(handOf({ expandedHand: initial?.key ?? "" })?.rest).toEqual({
      kind: "unseen",
      count: 3,
    })
    expect(handOf({ agent: { run: checkedTaskId("wf-1"), index: 1 } })).toMatchObject({
      owner: { run: "wf-1", index: 1 },
    })
  })

  it("走っているエージェントが複数いる行の手元は、最後に始まったもの", () => {
    const runs = [
      runOf("wf-1", [
        agent(0, "実装", { ...RUNNING, startedAt: 1 }),
        agent(1, "実装", { ...RUNNING, startedAt: 5 }),
        agent(2, "実装", { ...RUNNING, startedAt: 3 }),
      ]),
    ]

    expect(sheetOf({ plan: planOf(["実装"], 0), runs }).stages[0]?.body?.hand).toMatchObject({
      owner: { run: "wf-1", index: 1 },
    })
  })

  it("エージェントの手順の対象のファイルパスは、その手順の作業ディレクトリからの相対パスで出す", () => {
    const agentSteps = [
      {
        toolUseId: checkedToolUseId("tu-1"),
        name: "Read",
        input: { file_path: "/架空/レーン/src/a.ts" },
        cwd: "/架空/レーン",
        startedAt: 5000,
        failed: false,
      },
    ]
    const sheet = sheetOf({
      plan: planOf(["実装"], 0),
      runs: [runOf("wf-1", [agent(0, "実装", { ...RUNNING, steps: agentSteps, stepCount: 1 })])],
    })
    const hand = sheet.stages[0]?.body?.hand

    expect(hand?.kind === "agent" && hand.steps.map((each) => each.target)).toEqual(["src/a.ts"])
  })

  it.each(["working", "done"] as const)(
    "ワークプランの無い依頼（%s）は開いたままの行1つに全部の手順が入り、フェーズの外の手順を持たない",
    (result) => {
      const sheet = sheetOf({
        plan: { kind: "none" },
        result,
        steps: [1, 2, 3, 4, 5].map((n) => step(`tu-${String(n)}`, [])),
      })

      expect(sheet.planned).toBe(false)
      expect(sheet).not.toHaveProperty("loose")
      expect(sheet.stages).toHaveLength(1)
      expect(sheet.stages[0]?.body?.disclosure).toBe("pinned")
      expect(mainStepKeysOf(sheet.stages[0])).toEqual(["tu-2", "tu-3", "tu-4", "tu-5"])
    },
  )

  it("ワークプランの前の手順は、どの行にも付かず畳んだ「フェーズの外の手順」に入る", () => {
    const sheet = sheetOf({
      plan: planOf(["実装"], 0),
      steps: [step("before", []), step("inside", [0])],
    })

    expect(mainStepKeysOf(sheet.stages[0])).toEqual(["inside"])
    expect(sheet.loose).toMatchObject({ open: false, hand: { total: 1 } })
  })
})

describe("processSheetOf の失敗の着地", () => {
  const plan = planOf(numbered(6), 5)
  const steps = [step("before", []), ...oneStepEach(6), step("broken", [1], true)]
  const landedOn = (input: Partial<SheetInput>) =>
    sheetOf({
      plan,
      steps,
      result: "failed",
      ...input,
      opening: { landsOnFailure: true, ...input.opening },
    })

  it("失敗した手順を持つ行を、畳みを解いて開き、手元はメインの手順の全件にする", () => {
    const many = Array.from({ length: 6 }, (_unused, index) => step(`later-${String(index)}`, [1]))
    const sheet = landedOn({ steps: [step("broken", [1], true), ...many] })

    expect(sheet).not.toHaveProperty("doneFold")
    expect(disclosuresOf(sheet)).toEqual([
      ["segment-1", "opened"],
      ["segment-5", "pinned"],
    ])
    expect(mainStepKeysOf(sheet.stages[1])).toHaveLength(7)
  })

  it("担当のいる行でもメインの手元を出し、担当を選ぶとエージェントの手元に戻る", () => {
    const runs = [runOf("wf-1", [agent(0, "p1")])]

    expect(landedOn({ runs }).stages[1]?.body?.hand?.kind).toBe("main")
    expect(
      landedOn({ runs, opening: { agent: { run: checkedTaskId("wf-1"), index: 0 } } }).stages[1]
        ?.body?.hand,
    ).toMatchObject({ kind: "agent", owner: { index: 0 } })
  })

  it("着地のあとに別の行を開いても、行を閉じても、畳み直さない", () => {
    const other = landedOn({ opening: { stage: { kind: "stage", key: "segment-3" } } })
    const closed = landedOn({ opening: { stage: { kind: "none" } } })

    expect(disclosuresOf(other).map(([key]) => key)).toEqual(["segment-3", "segment-5"])
    expect(disclosuresOf(closed).map(([key]) => key)).toEqual(["segment-5"])
    expect(other).not.toHaveProperty("doneFold")
    expect(closed).not.toHaveProperty("doneFold")
  })

  it("失敗した手順がフェーズの外なら、畳みはそのままで「フェーズの外の手順」を開く", () => {
    const sheet = landedOn({ steps: [step("before", [], true), ...oneStepEach(6)] })

    expect(sheet.loose?.open).toBe(true)
    expect(sheet.doneFold?.count).toBe(5)
  })
})

describe("processSheetOf の全部の行", () => {
  it("どのエージェントも、工程表の中のちょうど1つの行に入る", () => {
    const plan = planOf(["計画", ["左", "右"], "実装", "受け入れ"], 2)
    const runs = [
      runOf("wf-1", [agent(0, "計画"), agent(1, "左"), agent(2, "右"), agent(3, "知らない")], true),
      runOf("wf-2", [agent(0, "左"), agent(1, "実装", RUNNING)]),
    ]
    const sheet = sheetOf({ plan, runs })
    const seen = [...sheet.stages, ...sheet.outside].flatMap((stage) =>
      (stage.body?.crew ?? []).map((band) => `${band.run}/${String(band.index)}`),
    )

    expect(seen.toSorted()).toEqual(["wf-1/0", "wf-1/1", "wf-1/2", "wf-1/3", "wf-2/0", "wf-2/1"])
  })
})
