// ワークフロースクリプトの実装役の agent が、実装のフェーズの申告を残して終わったことを記録する `SubagentStop` フックの登録。

import type { HookCallbackMatcher, HookEvent } from "@anthropic-ai/claude-agent-sdk"

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { judgeImplementerStop } from "../../../work-plan/core/work-plan-gate.ts"
import type { CallReview } from "../../core/call-review.ts"

/**
 * `SubagentStop` フックを1つ登録する。
 * ワークフロースクリプトの写しで見えた agent（`agent_id` が写しにある）だけを {@link judgeImplementerStop} にかけ、止める判定のときは `reportUnreported` を呼んで記録する。
 * 終了は止めない。申告の漏れが影響するのはプログレスバーの表示だけと小さく、返却の注記と `work_plan` の差し戻しが補うため。
 */
export function implementerStopHooks(
  review: Pick<CallReview, "latestPlan" | "workflowAgentPhase" | "declaredStopped">,
  reportUnreported: () => void,
  onEvent: (event: SessionEvent) => void,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    SubagentStop: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "SubagentStop") {
              return {}
            }
            const agentPhaseTitle = review.workflowAgentPhase(input.agent_id)
            if (agentPhaseTitle === undefined) {
              return {}
            }
            const verdict = judgeImplementerStop(
              agentPhaseTitle,
              review.latestPlan(input.agent_id),
              input.stop_hook_active,
              review.declaredStopped(input.agent_id),
            )
            if (verdict.kind === "block") {
              reportUnreported()
              onEvent({
                kind: "gate-refused",
                source: "stop",
                reason: "implementer-stop-unreported",
                role: "delegate",
                mode: "reject",
              })
            }
            return {}
          },
        ],
      },
    ],
  }
}
