// ワークフローの図で選んだエージェントの手元（頭と手順の並び）の材料。引き継ぎは持たない。

import { summarizeToolInput } from "../../../../../../../shared/session-driver/tool-summary.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type {
  WorkflowAgentStep,
  WorkflowRun,
} from "../../../../../../../shared/session/workflow-run.ts"
import { formatElapsed } from "../../../../../../../shared/utils/elapsed-time.ts"
import { handAgentOf } from "../../../../../../domain/lane-phase.ts"
import { workflowAgentNameOf } from "../../../../../../domain/workflow-agent-name.ts"
import {
  type WorkflowDiagramBoxState,
  workflowBoxStateOf,
} from "../../../../../../domain/workflow-box-state.ts"
import { modelDisplayNameOf } from "../../../../../../features/run-setting/model-label.ts"
import type { SelectedWorkflowAgent } from "../../../stores/work-strip-step-list.ts"

/** 畳んだ姿で出す直近の手順の数。 */
export const WORKFLOW_HAND_RECENT = 4

/** 種類を渡さないエージェントの種類の字。 */
const DEFAULT_KIND = "既定のエージェント"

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

/** 手元の持ち主。`index` はエージェントの鍵。 */
export type WorkflowHandOwner = { readonly kind: "agent"; readonly index: number }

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
 * 手元に出す帯を選ぶ。選んだ帯がこのワークフロースクリプトにあればそれ、
 * 無ければ走っているエージェント（2つ以上なら最後に手順が始まったもの）、走っているものが無ければ最後に終わったもの。
 * エージェントがいなければ `hand` を持たない。
 * `models` はモデルの表示名を引く表。
 */
export function workflowHandOf(
  run: WorkflowRun,
  selected: SelectedWorkflowAgent,
  now: number,
  models: readonly ModelEffortSupport[],
): { readonly hand?: WorkflowAgentHand } {
  const chosenAgent =
    selected.kind === "agent" && selected.taskId === run.taskId
      ? run.agents.find((candidate) => candidate.index === selected.index)
      : undefined
  const fallback = handAgentOf(run)
  const agent = chosenAgent ?? (fallback.kind === "agent" ? fallback.agent : undefined)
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
      model: modelDisplayNameOf(agent.model ?? "", models),
      total: agent.stepCount,
      steps: agent.steps.map((step) => handStepOf(step, now)),
    },
  }
}

/** 手元の鍵。選んだ帯が替わると手元の開いた状態を畳み直す。 */
export function handKeyOf(owner: WorkflowHandOwner): string {
  return `agent-${String(owner.index)}`
}

/** エージェントの手順1行。走っている手順の `elapsed` は `now` までの経過。 */
export function handStepOf(step: WorkflowAgentStep, now: number): WorkflowHandStep {
  const finishedAt = step.finishedAt ?? now
  return {
    key: step.toolUseId,
    clock: CLOCK.format(step.startedAt),
    state: step.finishedAt === undefined ? "running" : step.failed ? "failed" : "done",
    tool: step.name,
    target: summarizeToolInput(step.name, step.input, "drop", step.cwd),
    elapsed: formatElapsed(Math.max(0, Math.round((finishedAt - step.startedAt) / 1000))),
  }
}
