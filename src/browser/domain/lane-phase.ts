// レーン1本のフェーズの状態と、今のフェーズの手元の名札。広い面の行と狭い画面の一覧が同じ導出を読む。

import type { LaneStatus } from "../../shared/session/lane.ts"
import type { WorkflowRun, WorkflowRunAgent } from "../../shared/session/workflow-run.ts"
import { workflowAgentNameOf } from "./workflow-agent-name.ts"
import { workflowBoxStateOf } from "./workflow-box-state.ts"

/** レーンのフェーズの状態。`stopped` は止めたレーンの今のフェーズ（走っていない）。 */
export type LanePhaseState = "done" | "current" | "stopped" | "upcoming"

/** レーンの決着を写したフェーズの状態。済んだレーンは全部済み、止めたレーンの今のフェーズは止めた形。 */
export function lanePhaseStateOf(
  status: LaneStatus,
  phaseState: "done" | "current" | "upcoming",
): LanePhaseState {
  if (status === "merged") {
    return "done"
  }
  return status === "stopped" && phaseState === "current" ? "stopped" : phaseState
}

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

/** 今のフェーズに出す名札。手元の持ち主が走っているときだけで、ほかは空。 */
export function handNameOf(run: WorkflowRun): string {
  const hand = handOwnerOf(run.agents.map((agent) => ({ agent, ended: run.ended })))
  return hand !== undefined && workflowBoxStateOf(hand.agent, hand.ended) === "running"
    ? workflowAgentNameOf(hand.agent)
    : ""
}

function lastStartedAtOf(agent: WorkflowRunAgent): number {
  return agent.steps.at(-1)?.startedAt ?? agent.startedAt ?? 0
}

function finishedAtOf(agent: WorkflowRunAgent): number {
  return agent.startedAt === undefined || agent.durationMs === undefined
    ? 0
    : agent.startedAt + agent.durationMs
}
