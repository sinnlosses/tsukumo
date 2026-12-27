// 工程表の担当。エージェントを段（ワークプランの区間）ごとの帯の群に分け、群の範囲・帯・「ほか n 件」・差し戻しの印を決める。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { WorkSegmentState } from "../../../../../../../shared/session/work-segment.ts"
import type {
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../shared/session/workflow-run.ts"
import type { WorkflowAgentStopReason } from "../../../../../../../shared/session/workflow-step.ts"
import { formatElapsed } from "../../../../../../../shared/utils/elapsed-time.ts"
import { workflowAgentNameOf } from "../../../../../../domain/workflow-agent-name.ts"
import {
  type WorkflowDiagramBoxState,
  workflowBoxStateOf,
} from "../../../../../../domain/workflow-box-state.ts"
import { modelDisplayNameOf } from "../../../../../../features/run-setting/model-label.ts"
import { agentEdgesOf } from "./workflow-diagram-edge.ts"

/** 帯の末尾の語の材料。`sentBack` は差し戻した済みの帯。`running` の `elapsed` は始まってからの経過。 */
export type BandTail =
  | { readonly kind: "running"; readonly elapsed?: string }
  | { readonly kind: "waiting" }
  | { readonly kind: "done"; readonly elapsed: string }
  | { readonly kind: "sentBack" }
  | { readonly kind: "failed"; readonly reason: WorkflowAgentStopReason }
  | { readonly kind: "stopped" }

/** エージェント1つの帯。鍵は実行 `run` と、実行ごとに振り直される `index` の組。`model` は表示名で、渡されていなければ空。`agentType` は種類の全名。`redo` は前の群と同じ種類でやり直す帯。 */
export type AgentBand = {
  readonly run: TaskId
  readonly index: number
  readonly state: WorkflowDiagramBoxState
  readonly name: string
  readonly model: string
  readonly agentType?: string
  readonly redo: boolean
  readonly tail: BandTail
}

/** 状態ごとの帯の数1つ。`label` は「済み 2」。 */
export type WorkflowAgentCount = {
  readonly state: WorkflowDiagramBoxState
  readonly count: number
  readonly label: string
}

/** 「ほか n 件」。`counts` は畳んだ帯の状態ごとの数。 */
export type OthersBand = {
  readonly count: number
  readonly counts: readonly WorkflowAgentCount[]
}

/** エージェントの帯の群。`first`・`span` は段の位置と幅、`key` は `first` の段の鍵。帯は `index` の順。 */
export type AgentBandGroup = {
  readonly key: string
  readonly first: number
  readonly span: number
  readonly bands: readonly AgentBand[]
}

/** 群の材料。`now` は作業中の帯の経過を数える時刻。 */
type BandGroupSource = {
  readonly run: WorkflowRun
  readonly phaseIds: readonly string[]
  readonly stageAt: ReadonlyMap<number, number>
  readonly planned: readonly { readonly key: string; readonly state: WorkSegmentState }[]
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
}

/** `phaseIds` で引けない群のために計画の段の後ろへ足す段。 */
type AppendedStage = {
  readonly key: string
  readonly name: string
}

/** 群1つの帯の上限。超えたら {@link keptBoxes} の4本と「ほか n 件」にする。 */
const BOX_LIMIT = 5

const BOX_PRIORITY = [
  "running",
  "failed",
  "waiting",
  "done",
  "stopped",
] as const satisfies readonly WorkflowDiagramBoxState[]

const COUNT_ORDER = [
  "running",
  "done",
  "failed",
  "waiting",
  "stopped",
] as const satisfies readonly WorkflowDiagramBoxState[]

const STATE_WORD = {
  running: "動いている",
  waiting: "待ち",
  done: "済み",
  failed: "失敗",
  stopped: "止まった",
} satisfies Record<WorkflowDiagramBoxState, string>

/** 帯の並びに上限を掛け、超えた分を「ほか n 件」にまとめる。`unfolded` なら掛けない。 */
export function limitedBandsOf(
  bands: readonly AgentBand[],
  unfolded: boolean,
): { readonly bands: readonly AgentBand[]; readonly others?: OthersBand } {
  if (unfolded || bands.length <= BOX_LIMIT) {
    return { bands }
  }
  const kept = keptBoxes(bands)
  const folded = bands.filter((band) => !kept.includes(band))
  return {
    bands: kept,
    others: {
      count: folded.length,
      counts: countsOf(folded.map((band) => band.state)),
    },
  }
}

/**
 * エージェントの帯の群（上限を掛ける前）と、`phaseIds` で引けない群の段。
 * エージェントは `phaseTitle` を `phaseIds` で引いたフェーズの位置を `stageAt` で段に当て、同じ段のエージェントを1つの群にする。
 * 引けた群は、次に引けた群の手前までの段を受け持つ。走っている群は今の段までで、今の段が範囲の外か無ければ1段。
 * 後ろに群の無い走っていない群は1段。範囲は計画の段（`planned`）の外へ伸ばさない。
 * 引けない群は `phaseIndex`・`phaseTitle` ごとに計画の段の後ろへ1段ずつ足す。
 */
export function bandGroupsOf(input: BandGroupSource): {
  readonly groups: readonly AgentBandGroup[]
  readonly appended: readonly AppendedStage[]
} {
  const { run, planned } = input
  const stateOf = stateLookupOf(run)
  const drafts = draftsOf(run.agents, (agent) => {
    const phaseAt = input.phaseIds.indexOf(agent.phaseTitle)
    return phaseAt < 0 ? undefined : input.stageAt.get(phaseAt)
  })
  const edges = agentEdgesOf(run.agents, drafts, stateOf)
  const marks = {
    redo: new Set(edges.map((edge) => edge.to)),
    sendsBack: new Set(edges.map((edge) => edge.from)),
  }
  const mappedStages = drafts.flatMap((draft) => (draft.stage === undefined ? [] : [draft.stage]))
  const currentStage = planned.findIndex(
    (stage) => stage.state === "current" || stage.state === "asking",
  )
  const unmapped = drafts.filter((draft) => draft.stage === undefined)
  const groups = drafts.map((draft): AgentBandGroup => {
    const position =
      draft.stage === undefined ? planned.length + unmapped.indexOf(draft) : draft.stage
    const next = mappedStages.find((stage) => stage > position)
    const running = draft.agents.some((agent) => stateOf(agent) === "running")
    const limit = next ?? planned.length
    const end =
      draft.stage === undefined
        ? position + 1
        : running
          ? currentStage >= position && currentStage < limit
            ? currentStage + 1
            : position + 1
          : (next ?? position + 1)
    return {
      key: planned[position]?.key ?? draft.key,
      first: position,
      span: end - position,
      bands: draft.agents.map((agent) =>
        bandOf(agent, {
          run: run.taskId,
          state: stateOf(agent),
          redo: marks.redo.has(agent.index),
          sendsBack: marks.sendsBack.has(agent.index),
          models: input.models,
          now: input.now,
        }),
      ),
    }
  })
  return {
    groups,
    appended: unmapped.map((draft): AppendedStage => ({ key: draft.key, name: draft.name })),
  }
}

/** 状態ごとの数を決まった順に。0 の状態は出さない。 */
function countsOf(states: readonly WorkflowDiagramBoxState[]): readonly WorkflowAgentCount[] {
  return COUNT_ORDER.flatMap((state) => {
    const count = states.filter((candidate) => candidate === state).length
    return count === 0 ? [] : [{ state, count, label: `${STATE_WORD[state]} ${String(count)}` }]
  })
}

/** 6本以上の帯から、状態の順（同じ状態の中では並びの後ろから）に4本を選び、元の並びの順で返す。 */
function keptBoxes(boxes: readonly AgentBand[]): readonly AgentBand[] {
  const chosen = boxes
    .toReversed()
    .toSorted((left, right) => BOX_PRIORITY.indexOf(left.state) - BOX_PRIORITY.indexOf(right.state))
    .slice(0, BOX_LIMIT - 1)
  return boxes.filter((box) => chosen.includes(box))
}

/** 群の下書き。`stage` は引けた計画の段の位置で、引けない群は持たない。`name` は引けない群の段の名前。 */
type GroupDraft = {
  readonly key: string
  readonly name: string
  readonly stage?: number
  readonly phaseIndex?: number
  readonly agents: readonly WorkflowRunAgent[]
}

/**
 * 引けた群を段の順に、引けない群をそのあとに並べる。
 * 引けない群どうしは `phaseIndex` の小さい順、同じなら最初に現れたエージェントの `index` の順。
 */
function draftsOf(
  agents: readonly WorkflowRunAgent[],
  stageOf: (agent: WorkflowRunAgent) => number | undefined,
): readonly GroupDraft[] {
  const drafts = agents
    .toSorted((left, right) => left.index - right.index)
    .reduce<readonly GroupDraft[]>((built, agent) => {
      const stage = stageOf(agent)
      const key =
        stage === undefined
          ? `${String(agent.phaseIndex ?? "")}\u0000${agent.phaseTitle}`
          : `stage-${String(stage)}`
      const existing = built.find((draft) => draft.key === key)
      return existing === undefined
        ? [
            ...built,
            {
              key,
              name: stageNameOf(agent),
              ...(stage === undefined ? {} : { stage }),
              ...(agent.phaseIndex === undefined ? {} : { phaseIndex: agent.phaseIndex }),
              agents: [agent],
            },
          ]
        : built.map((draft) =>
            draft === existing ? { ...draft, agents: [...draft.agents, agent] } : draft,
          )
    }, [])
  return drafts.toSorted(
    (left, right) =>
      (left.stage ?? Infinity) - (right.stage ?? Infinity) ||
      (left.phaseIndex ?? Infinity) - (right.phaseIndex ?? Infinity) ||
      firstIndexOf(left) - firstIndexOf(right),
  )
}

function firstIndexOf(draft: GroupDraft): number {
  return Math.min(...draft.agents.map((agent) => agent.index))
}

function stageNameOf(agent: WorkflowRunAgent): string {
  if (agent.phaseTitle !== "") {
    return agent.phaseTitle
  }
  return agent.phaseIndex === undefined ? "フェーズ" : `フェーズ ${String(agent.phaseIndex + 1)}`
}

function stateLookupOf(run: WorkflowRun): (agent: WorkflowRunAgent) => WorkflowDiagramBoxState {
  const states = new Map(
    run.agents.map((agent) => [agent.index, workflowBoxStateOf(agent, run.ended)]),
  )
  return (agent) => states.get(agent.index) ?? "done"
}

function bandOf(
  agent: WorkflowRunAgent,
  context: {
    readonly run: TaskId
    readonly state: WorkflowDiagramBoxState
    readonly redo: boolean
    readonly sendsBack: boolean
    readonly models: readonly ModelEffortSupport[]
    readonly now: number
  },
): AgentBand {
  return {
    run: context.run,
    index: agent.index,
    state: context.state,
    name: workflowAgentNameOf(agent),
    model: modelDisplayNameOf(agent.model ?? "", context.models),
    ...(agent.agentType === undefined ? {} : { agentType: agent.agentType }),
    redo: context.redo,
    tail: tailOf(agent, context),
  }
}

function tailOf(
  agent: WorkflowRunAgent,
  context: {
    readonly state: WorkflowDiagramBoxState
    readonly sendsBack: boolean
    readonly now: number
  },
): BandTail {
  const { state, sendsBack, now } = context
  switch (state) {
    case "running":
      return agent.startedAt === undefined
        ? { kind: "running" }
        : {
            kind: "running",
            elapsed: formatElapsed(Math.max(0, Math.round((now - agent.startedAt) / 1000))),
          }
    case "waiting":
      return { kind: "waiting" }
    case "done":
      return sendsBack
        ? { kind: "sentBack" }
        : {
            kind: "done",
            elapsed:
              agent.durationMs === undefined
                ? ""
                : formatElapsed(Math.round(agent.durationMs / 1000)),
          }
    case "failed":
      return { kind: "failed", reason: agent.stopReason ?? "failed" }
    case "stopped":
      return { kind: "stopped" }
  }
}
