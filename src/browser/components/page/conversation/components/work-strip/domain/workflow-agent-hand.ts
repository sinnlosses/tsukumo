// ワークフローの図で選んだエージェントか「メイン」の手元（頭と手順の並び）の材料。引き継ぎは持たない。

import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import { recordTimeAt } from "../../../../../../../shared/session/session-record.ts"
import { type TurnStep, toolDuration } from "../../../../../../../shared/session/turn-step.ts"
import type {
  WorkflowAgentStep,
  WorkflowRun,
  WorkflowRunAgent,
} from "../../../../../../../shared/session/workflow-run.ts"
import { formatElapsed, formatMeasured } from "../../../../../../../shared/utils/elapsed-time.ts"
import { summarizeToolInput } from "../../../../../../domain/tool-summary.ts"
import { workflowAgentNameOf } from "../../../../../../domain/workflow-agent-name.ts"
import { modelDisplayNameOf } from "../../../../../../features/run-setting/model-label.ts"
import {
  type WorkflowDiagramBoxState,
  workflowBoxStateOf,
} from "../../../domain/workflow-box-state.ts"
import type { SelectedWorkflowAgent } from "../../../stores/work-strip-step-list.ts"
import type { MainBandGroup, OneRowDiagram } from "./one-row-diagram.ts"

/** 畳んだ姿で出す直近の手順の数。 */
export const WORKFLOW_HAND_RECENT = 4

/** 種類を渡さないエージェントの種類の字。 */
const DEFAULT_KIND = "既定のエージェント"

/** 「メイン」の群の手元の種類の字。図の「メイン」と同じ語。 */
const MAIN_KIND = "メイン"

const STAGE_NAME_SEPARATOR = "・"

const CLOCK = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})

/** 手元の手順1行。`elapsed` は終わった手順の所要と走っている手順の経過。 */
export type WorkflowHandStep = {
  readonly key: string
  readonly clock: string
  readonly state: "running" | "done" | "failed"
  readonly tool: string
  readonly target: string
  readonly elapsed: string
}

/** 手元の持ち主。エージェント（`index` はその鍵）か、段の位置が `first` の「メイン」の群。 */
export type WorkflowHandOwner =
  | { readonly kind: "agent"; readonly index: number }
  | { readonly kind: "main"; readonly first: number }

/**
 * 選んだ帯の手元。`chosen` は利用者が帯を押して選んだか（自動で選んだときは偽で、帯は塗らない）。`steps` は古い順で持っている分（エージェントは最大 20 件）、`total` は始まった手順の総数。
 * `model` はモデルの表示名で、渡されていなければ空。
 */
export type WorkflowAgentHand = {
  readonly owner: WorkflowHandOwner
  readonly chosen: boolean
  readonly state: WorkflowDiagramBoxState
  readonly name: string
  readonly kind: string
  readonly model: string
  readonly total: number
  readonly steps: readonly WorkflowHandStep[]
}

/**
 * 手元に出す帯を選ぶ。選んだ帯がこのワークフロースクリプトにあればそれ（「メイン」は `diagram` のその群に手順が1件以上あるときだけ）、
 * 無ければ走っているエージェント（2つ以上なら最後に手順が始まったもの）、走っているものが無ければ最後に終わったもの。
 * エージェントがいなければ `hand` を持たない。
 * `diagram` はその実行の1段の図で、`models` はモデルの表示名を引く表、`cwd` はメインの手順の対象のパスの基準（会話の作業ディレクトリ）。
 */
export function workflowHandOf(
  run: WorkflowRun,
  selected: SelectedWorkflowAgent,
  now: number,
  context: {
    readonly diagram?: OneRowDiagram
    readonly models: readonly ModelEffortSupport[]
    readonly cwd?: string
  },
): { readonly hand?: WorkflowAgentHand } {
  const { diagram } = context
  const main =
    selected.kind === "main" && selected.taskId === run.taskId
      ? diagram?.groups.find(
          (group): group is MainBandGroup =>
            group.kind === "main" && group.first === selected.first,
        )
      : undefined
  if (diagram !== undefined && main !== undefined && main.steps.length > 0) {
    return { hand: mainHandOf(diagram, main, now, context.cwd) }
  }
  const running = run.agents
    .filter((agent) => workflowBoxStateOf(agent, run.ended) === "running")
    .toSorted((left, right) => lastStartedAtOf(left) - lastStartedAtOf(right))
  const chosenAgent =
    selected.kind === "agent" && selected.taskId === run.taskId
      ? run.agents.find((candidate) => candidate.index === selected.index)
      : undefined
  const agent =
    chosenAgent ??
    running.at(-1) ??
    run.agents.toSorted((left, right) => finishedAtOf(left) - finishedAtOf(right)).at(-1)
  if (agent === undefined) {
    return {}
  }
  return {
    hand: {
      owner: { kind: "agent", index: agent.index },
      chosen: chosenAgent !== undefined,
      state: workflowBoxStateOf(agent, run.ended),
      name: workflowAgentNameOf(agent),
      kind: agent.agentType ?? DEFAULT_KIND,
      model: modelDisplayNameOf(agent.model ?? "", context.models),
      total: agent.stepCount,
      steps: agent.steps.map((step) => handStepOf(step, now)),
    },
  }
}

/** 手元の鍵。選んだ帯が替わると手元の開いた状態を畳み直す。 */
export function handKeyOf(owner: WorkflowHandOwner): string {
  return owner.kind === "agent" ? `agent-${String(owner.index)}` : `main-${String(owner.first)}`
}

/** 「メイン」の群の手元。名札は群の段の名前の「・」つなぎ。 */
function mainHandOf(
  diagram: OneRowDiagram,
  group: MainBandGroup,
  now: number,
  cwd?: string,
): WorkflowAgentHand {
  const shown = group.steps.map((step) => mainHandStepOf(step, now, cwd))
  return {
    owner: { kind: "main", first: group.first },
    chosen: true,
    state: shown.some((step) => step.state === "running") ? "running" : "done",
    name: diagram.stages
      .slice(group.first, group.first + group.span)
      .map((stage) => stage.name)
      .join(STAGE_NAME_SEPARATOR),
    kind: MAIN_KIND,
    model: "",
    total: group.steps.length,
    steps: shown,
  }
}

function mainHandStepOf(step: TurnStep, now: number, cwd?: string): WorkflowHandStep {
  const startedAt = recordTimeAt(step.startedAt)
  const duration = toolDuration(step)
  const elapsed =
    duration.kind === "known"
      ? formatMeasured(duration)
      : step.status.kind === "running" && startedAt !== undefined
        ? formatElapsed(Math.max(0, Math.round((now - startedAt) / 1000)))
        : ""
  return {
    key: step.toolUseId,
    clock: startedAt === undefined ? "" : CLOCK.format(startedAt),
    state: step.status.kind,
    tool: step.name,
    target: summarizeToolInput(step.name, step.input, cwd),
    elapsed,
  }
}

function lastStartedAtOf(agent: WorkflowRunAgent): number {
  return agent.steps.at(-1)?.startedAt ?? agent.startedAt ?? 0
}

function finishedAtOf(agent: WorkflowRunAgent): number {
  return agent.startedAt === undefined || agent.durationMs === undefined
    ? 0
    : agent.startedAt + agent.durationMs
}

function handStepOf(step: WorkflowAgentStep, now: number): WorkflowHandStep {
  const finishedAt = step.finishedAt ?? now
  return {
    key: step.toolUseId,
    clock: CLOCK.format(step.startedAt),
    state: step.finishedAt === undefined ? "running" : step.failed ? "failed" : "done",
    tool: step.name,
    target: summarizeToolInput(step.name, step.input, step.cwd),
    elapsed: formatElapsed(Math.max(0, Math.round((finishedAt - step.startedAt) / 1000))),
  }
}
