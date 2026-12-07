// `PermissionDenied` のフックの登録を組み立てる。

import type { HookCallbackMatcher, HookEvent } from "@anthropic-ai/claude-agent-sdk"

import type { DenialGrants } from "../../core/denial-grant.ts"

/**
 * 自動判定の拒否を受ける `PermissionDenied` フックを1つ登録する（サブエージェントの中の拒否も同じフックに来る。登録するかは `deny` が決める）。
 * 入力（`tool_input`）は一度だけの許可の照合のために `deny` へ渡すだけで、イベントには載らない。
 * `retry` は返さない（モデルは拒否の文の指示で自分から打ち直す）。
 */
export function permissionDeniedHooks(
  deny: DenialGrants["deny"],
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    PermissionDenied: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PermissionDenied") {
              return {}
            }
            deny({
              toolUseId: input.tool_use_id,
              toolName: input.tool_name,
              input: input.tool_input,
              reason: input.reason,
              ...(input.agent_id === undefined ? {} : { agentId: input.agent_id }),
            })
            return {}
          },
        ],
      },
    ],
  }
}
