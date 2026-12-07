// ワークフロースクリプトのエージェント1つの箱の状態。

import type { WorkflowAgent } from "../../../../../shared/session/workflow-step.ts"

/** 箱の状態。`stopped` は終わったワークフロースクリプトに走っている・待ちのまま残ったエージェント。 */
export type WorkflowDiagramBoxState = "running" | "waiting" | "done" | "failed" | "stopped"

/** エージェント1つの箱の状態。`ended` はワークフロースクリプトが顔ぶれから外れた印。 */
export function workflowBoxStateOf(
  agent: Pick<WorkflowAgent, "state" | "startedAt">,
  ended: boolean,
): WorkflowDiagramBoxState {
  switch (agent.state) {
    case "done":
      return "done"
    case "error":
      return "failed"
    case "progress":
      return ended ? "stopped" : "running"
    case "start":
      return ended ? "stopped" : agent.startedAt === undefined ? "waiting" : "running"
  }
}
