// 工程表の担当のあいだの差し戻しの辺（差し戻したエージェントと、やり直すエージェント）を決める。

import type { WorkflowRunAgent } from "../../../../../../../shared/session/workflow-run.ts"

/** 差し戻しの辺1本。`from` は差し戻したエージェント、`to` はやり直すエージェントの `index`。 */
export type AgentEdge = {
  readonly from: number
  readonly to: number
}

/**
 * 差し戻しの辺。B が A の「後」なのは、A が終わっていて A の終わり（`startedAt` + `durationMs`）が B の `queuedAt` 以前のとき。
 * 終わりの時刻が分からないエージェント（`durationMs` か `startedAt` が無い）は前の側にならない。
 * 「後」は推移的なので、間にエージェントを挟める組を除いた直前の組だけを辺にする。
 * 辺の先は、種類が自分の群の頭（先頭のエージェント）と違い、`groups` の前の群に同じ種類（`general-purpose` と種類の無いものを除く）の待ちでないエージェントがいる、やり直しのエージェントだけ。
 * `stateOf` は帯の状態（`waiting` を見る）。
 */
export function agentEdgesOf(
  agents: readonly WorkflowRunAgent[],
  groups: readonly { readonly agents: readonly WorkflowRunAgent[] }[],
  stateOf: (agent: WorkflowRunAgent) => string,
): readonly AgentEdge[] {
  const positionOf = (agent: WorkflowRunAgent): number =>
    groups.findIndex((group) => group.agents.includes(agent))
  const redoes = (agent: WorkflowRunAgent): boolean =>
    agent.agentType !== undefined &&
    agent.agentType !== "general-purpose" &&
    agent.agentType !== groups[positionOf(agent)]?.agents[0]?.agentType &&
    agents.some(
      (earlier) =>
        earlier.agentType === agent.agentType &&
        positionOf(earlier) < positionOf(agent) &&
        stateOf(earlier) !== "waiting",
    )
  return agents
    .filter(redoes)
    .flatMap((later) =>
      agents
        .filter(
          (before) =>
            isAfter(before, later) &&
            !agents.some((between) => isAfter(before, between) && isAfter(between, later)),
        )
        .map((before): AgentEdge => ({ from: before.index, to: later.index })),
    )
}

function isAfter(before: WorkflowRunAgent, later: WorkflowRunAgent): boolean {
  if (before === later || (before.state !== "done" && before.state !== "error")) {
    return false
  }
  const { startedAt, durationMs } = before
  return (
    startedAt !== undefined &&
    durationMs !== undefined &&
    later.queuedAt !== undefined &&
    startedAt + durationMs <= later.queuedAt
  )
}
