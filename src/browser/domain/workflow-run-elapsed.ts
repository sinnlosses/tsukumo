// ワークフロースクリプト1本の所要。図の見出し・レーンの見出し・狭い画面の手順の一覧が同じ求め方で読む。

import type { WorkflowRun } from "../../shared/session/workflow-run.ts"
import type { MeasuredTime } from "../../shared/utils/elapsed-time.ts"

/** ワークフロースクリプト全体の所要（最初に始まったエージェントから {@link workflowRunEndOf} まで）。始まったエージェントが無ければ `unknown`。 */
export function workflowRunElapsedOf(run: WorkflowRun, now: number): MeasuredTime {
  const starts = run.agents.flatMap((agent) =>
    agent.startedAt === undefined ? [] : [agent.startedAt],
  )
  if (starts.length === 0) {
    return { kind: "unknown" }
  }
  return {
    kind: "known",
    milliseconds: Math.max(0, workflowRunEndOf(run, now) - Math.min(...starts)),
  }
}

/** ワークフロースクリプトの終わりの時刻。終わっていれば最後に終わったエージェントの終わり、走っていれば（終わりの分かるエージェントが無ければ）`now`。 */
export function workflowRunEndOf(run: WorkflowRun, now: number): number {
  const settled = run.agents.every((agent) => agent.state === "done" || agent.state === "error")
  const ends = run.agents.flatMap((agent) =>
    agent.startedAt === undefined || agent.durationMs === undefined
      ? []
      : [agent.startedAt + agent.durationMs],
  )
  return (run.ended || settled) && ends.length > 0 ? Math.max(...ends) : now
}
