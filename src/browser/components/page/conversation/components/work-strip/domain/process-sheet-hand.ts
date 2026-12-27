// 工程表の手元（エージェントの直近の手順か、メインの手順）の材料。どちらも古い順に並べ、畳んだ姿は直近の数件だけを持つ。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { WorkflowRunAgent } from "../../../../../../../shared/session/workflow-run.ts"
import type { CurrentWorkStepGroup } from "../../../../../../features/current-work/current-work-step.ts"
import type { AgentBand } from "./band-group.ts"
import { lastStepsOf } from "./phase-detail.ts"
import { handStepOf, WORKFLOW_HAND_RECENT, type WorkflowHandStep } from "./workflow-agent-hand.ts"

/** エージェントの鍵。`index` は実行ごとに振り直されるので、実行と組で持つ。 */
export type AgentKey = { readonly run: TaskId; readonly index: number }

/** 出していない手順。`folded` は全部を出せる、`unseen` は手元に残っていない古い手順の数。 */
type HandRest =
  | { readonly kind: "none" }
  | { readonly kind: "folded" }
  | { readonly kind: "unseen"; readonly count: number }

/** `key` は全部を出した手元を覚える鍵、`name` は持ち主の名札、`total` は始まった手順の総数。 */
type AgentHand = {
  readonly kind: "agent"
  readonly key: string
  readonly owner: AgentKey
  readonly name: string
  readonly steps: readonly WorkflowHandStep[]
  readonly total: number
  readonly rest: HandRest
}

export type MainHand = {
  readonly kind: "main"
  readonly key: string
  readonly groups: readonly CurrentWorkStepGroup[]
  readonly total: number
  readonly rest: HandRest
}

export type StageHand = AgentHand | MainHand

export function isSameAgent(left: AgentKey, right: AgentKey): boolean {
  return left.run === right.run && left.index === right.index
}

export function agentHandOf(
  owner: Pick<AgentBand, "run" | "index" | "name">,
  agent: WorkflowRunAgent,
  options: { readonly now: number; readonly expandedHand?: string },
): AgentHand {
  const key = `agent-${owner.run}-${String(owner.index)}`
  const expanded = options.expandedHand === key
  const shown = expanded ? agent.steps : agent.steps.slice(-WORKFLOW_HAND_RECENT)
  const missing = agent.stepCount - shown.length
  return {
    kind: "agent",
    key,
    owner: { run: owner.run, index: owner.index },
    name: owner.name,
    steps: shown.map((step) => handStepOf(step, options.now)),
    total: agent.stepCount,
    rest:
      missing <= 0
        ? { kind: "none" }
        : expanded
          ? { kind: "unseen", count: missing }
          : { kind: "folded" },
  }
}

/** `groups` は `currentWorkStepGroups` の並び（群も群の中も新しい順）。 */
export function mainHandOf(
  key: string,
  groups: readonly CurrentWorkStepGroup[],
  expanded: boolean,
): MainHand {
  const oldestFirst = groups
    .map((group) => ({ ...group, steps: group.steps.toReversed() }))
    .toReversed()
  const shown = expanded ? oldestFirst : lastStepsOf(oldestFirst, WORKFLOW_HAND_RECENT)
  const total = stepCountOf(groups)
  return {
    kind: "main",
    key,
    groups: shown,
    total,
    rest: stepCountOf(shown) < total ? { kind: "folded" } : { kind: "none" },
  }
}

function stepCountOf(groups: readonly CurrentWorkStepGroup[]): number {
  return groups.reduce((sum, group) => sum + group.steps.length, 0)
}
