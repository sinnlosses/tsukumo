// 止めたレーンの止めた事情と、失敗の語の表の置き場。

import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import type { WorkflowAgentStopReason } from "../../../../../../../shared/session/workflow-step.ts"
import type { LaneView } from "../../../../../../domain/lane-view.ts"

const STOP_REASON_WORD = {
  skipped: "飛ばした",
  blocked: "安全の判定で止まった",
  stalled: "応答が止まった",
  failed: "失敗した",
} satisfies Record<WorkflowAgentStopReason, string>

/** エージェントの失敗の語。`stopReason` が無い失敗は「失敗した」。 */
export function stopReasonWordOf(reason?: WorkflowAgentStopReason): string {
  return STOP_REASON_WORD[reason ?? "failed"]
}

/**
 * 止めたレーンの実行で、`error` のエージェントのうち最後に始まったものの失敗の語。
 * 実行が無い・`error` のエージェントが無いときは空。
 */
export function laneStopReasonOf(view: LaneView, runs: readonly WorkflowRun[]): string {
  const run = runs.find((candidate) => candidate.taskId === view.lane.run)
  if (run === undefined) {
    return ""
  }
  const [last] = run.agents
    .filter((agent) => agent.state === "error")
    .toSorted((left, right) => (right.startedAt ?? -1) - (left.startedAt ?? -1))
  return last === undefined ? "" : stopReasonWordOf(last.stopReason)
}
