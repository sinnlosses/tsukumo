// レーン1本のフェーズの状態と、今のフェーズの手元の名札。広い面の行と狭い画面の一覧が同じ導出を読む。

import type { LaneStatus } from "../../shared/session/lane.ts"
import type { WorkflowRun, WorkflowRunAgent } from "../../shared/session/workflow-run.ts"
import { workflowAgentNameOf } from "./workflow-agent-name.ts"
import { workflowBoxStateOf } from "./workflow-box-state.ts"

/** レーンのフェーズの状態。`stopped` は止めたレーンの今のフェーズ（走っていない）。 */
export type LanePhaseState = "done" | "current" | "stopped" | "upcoming"

/** 済んだレーンの見出し。 */
export const MERGED_HEADING = "マージ済み"

/** 止めたレーンの見出し「<フェーズの名前>で止めた」。名前が無ければ「作業中で止めた」。 */
export function stoppedHeadingOf(phaseName: string): string {
  return `${phaseName === "" ? "作業中" : phaseName}で止めた`
}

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
 * 走っているフェーズの手元の持ち主。走っているエージェント（2つ以上なら最後に手順が始まったもの）、
 * 走っているものが無ければ最後に終わったもの。エージェントがいなければ `none`。
 */
export function handAgentOf(
  run: WorkflowRun,
): { readonly kind: "agent"; readonly agent: WorkflowRunAgent } | { readonly kind: "none" } {
  const running = run.agents
    .filter((agent) => workflowBoxStateOf(agent, run.ended) === "running")
    .toSorted((left, right) => lastStartedAtOf(left) - lastStartedAtOf(right))
  const agent =
    running.at(-1) ??
    run.agents.toSorted((left, right) => finishedAtOf(left) - finishedAtOf(right)).at(-1)
  return agent === undefined ? { kind: "none" } : { kind: "agent", agent }
}

/** 今のフェーズに出す名札。手元の持ち主が走っているときだけで、ほかは空。 */
export function handNameOf(run: WorkflowRun): string {
  const hand = handAgentOf(run)
  return hand.kind === "agent" && workflowBoxStateOf(hand.agent, run.ended) === "running"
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
