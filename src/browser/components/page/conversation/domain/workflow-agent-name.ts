// ワークフロースクリプトのエージェントの名札。

import type { WorkflowAgent } from "../../../../../shared/session/workflow-step.ts"

/** 名札。`label`、無ければ種類の短い名、それも無ければ「エージェント n」。 */
export function workflowAgentNameOf(
  agent: Pick<WorkflowAgent, "index" | "label" | "agentType">,
): string {
  return agent.label ?? agent.agentType?.split(":").at(-1) ?? `エージェント ${String(agent.index)}`
}
