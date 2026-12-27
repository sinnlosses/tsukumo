// ワークフロースクリプト1本の終わりの時刻。

import type { WorkflowRun } from "../../../../../shared/session/workflow-run.ts"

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
