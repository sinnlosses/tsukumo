// いま何をしているかを言う源を、強い順に1つ選ぶ。文言は持たず、選んだ源をそのままの値で返す。

import type { ApiTrouble } from "../../../../../shared/session-driver/api-trouble.ts"
import type { BackgroundTask } from "../../../../../shared/session-driver/background-task.ts"
import type { StampedPendingAsk } from "../../../../../shared/session-driver/pending-ask.ts"
import type { TaskId } from "../../../../../shared/session-driver/task-id.ts"
import { recordTimeAt, type SessionRecord } from "../../../../../shared/session/session-record.ts"
import type { ReportDrafting, TurnProgress } from "../../../../../shared/session/turn-progress.ts"
import type { TurnStep, TurnStepList } from "../../../../../shared/session/turn-step.ts"
import { type LatestWorkPlan, plannedPhasesOf } from "../../../../../shared/session/work-plan.ts"
import {
  hookedAgents,
  type WorkflowAgent,
  type WorkflowProgress,
  type WorkflowStep,
} from "../../../../../shared/session/workflow-step.ts"
import { workflowBoxStateOf } from "../../../../domain/workflow-box-state.ts"
import { backgroundSummaryLabel } from "../../../../features/current-work/current-work-step.ts"
import { isSlashClear } from "./slash-clear.ts"

export type WorkActivitySource = {
  readonly turnStepList: Extract<TurnStepList, { readonly kind: "turn" }>
  readonly firstPending?: StampedPendingAsk
  readonly reportDrafting: ReportDrafting
  readonly backgroundTasks: readonly BackgroundTask[]
  readonly workflowSteps: readonly WorkflowStep[]
  readonly workflowProgress: readonly WorkflowProgress[]
  readonly turn: TurnProgress
  readonly apiTrouble: ApiTrouble
  readonly records: readonly SessionRecord[]
  /** 表示中のワークプランのフェーズの id から名前への引き。手順の合間に走る agent の `phaseTitle`（id）を名前で言うのに使う。 */
  readonly phaseNames: Readonly<Record<string, string>>
  readonly now: number
  /** 会話の作業ディレクトリ。メインの手順の対象のパスはここを基準に外す。 */
  readonly cwd?: string
}

/**
 * 手順の源。`background-agent` の `delegation` は依頼の `Agent`・`Task` の手順で、
 * `background-thinking` は手順の合間に走っているワークフロースクリプトの agent。
 */
type StepSource =
  | { readonly kind: "running"; readonly step: TurnStep }
  | {
      readonly kind: "background-agent"
      readonly task: BackgroundTask
      readonly delegation?: TurnStep
    }
  | { readonly kind: "background-step"; readonly step: WorkflowStep }
  | {
      readonly kind: "background-thinking"
      readonly agent: WorkflowAgent
      /** `agent.phaseTitle`（id）から引いたワークプランのフェーズの名前。引けなければ空。 */
      readonly phaseName: string
    }
  | { readonly kind: "background-summary"; readonly label: string }
  | { readonly kind: "thinking"; readonly cleared: boolean }

type BusySource =
  | { readonly kind: "drafting" }
  | { readonly kind: "parallel"; readonly count: number; readonly beneath: StepSource }
  | StepSource

/** 選んだ源。再試行と並走は、その下で選ばれた源を `beneath` に持つ。 */
export type PickedWorkSource =
  | { readonly kind: "asking" }
  | {
      readonly kind: "retrying"
      readonly trouble: Extract<ApiTrouble, { readonly kind: "retrying" }>
      readonly beneath: BusySource
    }
  | BusySource

type SteppedBackground =
  | { readonly kind: "agent"; readonly task: BackgroundTask }
  | { readonly kind: "workflow"; readonly taskId: TaskId; readonly step: WorkflowStep }

/**
 * 強い順に1つ: 答え待ち → API の再試行中 → report を書いている途中 → ワークフローのエージェントが2つ以上並んで走っている → 走っている手順 →
 * 手順を持つバックグラウンドタスクのうちいちばん新しく手順が始まったもの
 * （サブエージェント、ワークフロースクリプトの走っている手順、手順の合間に走っている agent）→
 * 手順を持たないものも含めたバックグラウンドタスクの説明 → 考えている。
 */
export function pickWorkSource(source: WorkActivitySource): PickedWorkSource {
  if (source.firstPending !== undefined) {
    return { kind: "asking" }
  }
  const busy = busySourceOf(source)
  return source.turn.kind === "running" && source.apiTrouble.kind === "retrying"
    ? { kind: "retrying", trouble: source.apiTrouble, beneath: busy }
    : busy
}

/**
 * 源をワークフロースクリプトの実行1本（表示するレーンの実行）に絞る。依頼の手順は空にし、ワークフローの手順・写し・バックグラウンドタスクはその実行のものだけにする。
 * 答え待ち・再試行・レポートの下書きは会話のものなので残す。
 */
export function laneActivitySourceOf(source: WorkActivitySource, run: TaskId): WorkActivitySource {
  return {
    ...source,
    turnStepList: { ...source.turnStepList, steps: [] },
    workflowSteps: source.workflowSteps.filter((step) => step.taskId === run),
    workflowProgress: source.workflowProgress.filter((progress) => progress.taskId === run),
    backgroundTasks: source.backgroundTasks.filter((task) => task.taskId === run),
  }
}

/** 源から、ワークフロースクリプトの実行 `runs` の手順・写し・バックグラウンドタスクを外す。メインの手順は残す。 */
export function withoutRunsOf(
  source: WorkActivitySource,
  runs: readonly TaskId[],
): WorkActivitySource {
  return {
    ...source,
    workflowSteps: source.workflowSteps.filter((step) => !runs.includes(step.taskId)),
    workflowProgress: source.workflowProgress.filter((progress) => !runs.includes(progress.taskId)),
    backgroundTasks: source.backgroundTasks.filter((task) => !runs.includes(task.taskId)),
  }
}

/** ワークプランのフェーズの id から名前への引き。id を持たないワークプランと `none` は空。 */
export function phaseNamesOf(plan: LatestWorkPlan): Readonly<Record<string, string>> {
  return plan.kind === "none"
    ? {}
    : Object.fromEntries(
        plannedPhasesOf(plan).flatMap((phase) => {
          const id = plan.phaseIds[phase.index]
          return id === undefined ? [] : [[id, phase.name] as const]
        }),
      )
}

/** 実行のうち、ワークフローの手順が最も新しく始まったもの。同時刻と、どれにも手順が無いときは `runs` の後ろの方。 */
export function newestSteppedRunOf(
  runs: readonly [TaskId, ...TaskId[]],
  workflowSteps: readonly WorkflowStep[],
): TaskId {
  const startedAtOf = (run: TaskId): number =>
    Math.max(...workflowSteps.filter((step) => step.taskId === run).map((step) => step.startedAt))
  return runs.reduce((newest, run) => (startedAtOf(run) >= startedAtOf(newest) ? run : newest))
}

function busySourceOf(source: WorkActivitySource): BusySource {
  if (source.reportDrafting.kind === "drafting") {
    return { kind: "drafting" }
  }
  const step = stepSourceOf(source)
  const count = source.workflowProgress
    .flatMap((progress) => progress.agents)
    .filter((agent) => workflowBoxStateOf(agent, false) === "running").length
  return count >= 2 ? { kind: "parallel", count, beneath: step } : step
}

function stepSourceOf(source: WorkActivitySource): StepSource {
  const { steps } = source.turnStepList
  const running = steps.findLast((step) => step.status.kind === "running")
  if (running !== undefined) {
    return { kind: "running", step: running }
  }
  const stepped = latestSteppedBackground(source)
  if (stepped?.kind === "agent") {
    const delegation = steps.findLast((step) => step.name === "Agent" || step.name === "Task")
    return {
      kind: "background-agent",
      task: stepped.task,
      ...(delegation === undefined ? {} : { delegation }),
    }
  }
  if (stepped !== undefined) {
    if (stepped.step.running) {
      return { kind: "background-step", step: stepped.step }
    }
    const progress = source.workflowProgress.find(
      (candidate) => candidate.taskId === stepped.taskId,
    )
    const agent =
      progress === undefined
        ? undefined
        : hookedAgents(progress).findLast(
            (candidate) => candidate.state === "start" || candidate.state === "progress",
          )
    if (agent !== undefined) {
      return {
        kind: "background-thinking",
        agent,
        phaseName: source.phaseNames[agent.phaseTitle] ?? "",
      }
    }
  }
  const label = backgroundSummaryLabel(source.backgroundTasks)
  if (label !== undefined) {
    return { kind: "background-summary", label }
  }
  const request = source.records.findLast((record) => record.kind === "request")
  return { kind: "thinking", cleared: isSlashClear(request?.text ?? "") }
}

/**
 * 手順を持つバックグラウンドタスク（ワークフロースクリプト・サブエージェント）のうち、いちばん新しく手順が始まったもの。同時刻なら顔ぶれの後ろの方。
 * サブエージェントの手順はタスクに結ばれないので、サブエージェント全体で1つの候補とし、始まりは中の手順の最後のもの
 * （復元した手順は始まりが分からず、最古として扱う）。
 */
function latestSteppedBackground(source: WorkActivitySource): SteppedBackground | undefined {
  const nested = source.turnStepList.steps.filter((step) => step.nested)
  const agentStartedAt = Math.max(
    ...nested.map((step) => recordTimeAt(step.startedAt) ?? Number.NEGATIVE_INFINITY),
  )
  const lastAgentIndex = source.backgroundTasks.findLastIndex((task) => task.kind === "agent")
  const candidates = source.backgroundTasks.flatMap(
    (task, index): readonly { readonly startedAt: number; readonly found: SteppedBackground }[] => {
      if (task.kind === "workflow") {
        const step = source.workflowSteps.find((candidate) => candidate.taskId === task.taskId)
        return step === undefined
          ? []
          : [{ startedAt: step.startedAt, found: { kind: "workflow", taskId: task.taskId, step } }]
      }
      return index === lastAgentIndex && nested.length > 0
        ? [{ startedAt: agentStartedAt, found: { kind: "agent", task } }]
        : []
    },
  )
  return candidates.reduce<(typeof candidates)[number] | undefined>(
    (best, candidate) =>
      best === undefined || candidate.startedAt >= best.startedAt ? candidate : best,
    undefined,
  )?.found
}
