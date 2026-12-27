// レーン1本の手元の持ち主。

import type { WorkflowRunAgent } from "../../../../../shared/session/workflow-run.ts"
import { workflowBoxStateOf } from "./workflow-box-state.ts"

/**
 * 手元の持ち主。走っているエージェント（2つ以上なら最後に手順が始まったもの）、
 * 走っているものが無ければ最後に終わったもの。`ended` はそのエージェントの実行が終わった印。
 */
export function handOwnerOf<
  Member extends { readonly agent: WorkflowRunAgent; readonly ended: boolean },
>(members: readonly Member[]): Member | undefined {
  const running = members
    .filter(({ agent, ended }) => workflowBoxStateOf(agent, ended) === "running")
    .toSorted((left, right) => lastStartedAtOf(left.agent) - lastStartedAtOf(right.agent))
  return (
    running.at(-1) ??
    members.toSorted((left, right) => finishedAtOf(left.agent) - finishedAtOf(right.agent)).at(-1)
  )
}

function lastStartedAtOf(agent: WorkflowRunAgent): number {
  return agent.steps.at(-1)?.startedAt ?? agent.startedAt ?? 0
}

function finishedAtOf(agent: WorkflowRunAgent): number {
  return agent.startedAt === undefined || agent.durationMs === undefined
    ? 0
    : agent.startedAt + agent.durationMs
}
