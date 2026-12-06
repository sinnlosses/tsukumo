// `PostToolUse`・`PostToolUseFailure` のフックの登録を組み立てる。

import type { BaseHookInput, HookCallbackMatcher, HookEvent } from "@anthropic-ai/claude-agent-sdk"

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { parseToolUseId } from "../../../../shared/session/tool-use-id.ts"
import type { ExternalToolMark } from "../../core/external-tool-mark.ts"
import {
  type ToolHookClock,
  type ToolHookDurationLap,
  toolHookDurationTool,
} from "../../core/tool-hook-clock.ts"
import { confirmedSettingEvents, isInSubagent } from "./sdk-hook-output.ts"

export type PostToolUseHookPorts = {
  readonly onEvent: (event: SessionEvent) => void
  readonly externalToolMark: Pick<ExternalToolMark, "observeTool">
  readonly hookClock: Pick<ToolHookClock, "finished">
  readonly diagnose: (lap: ToolHookDurationLap) => void
}

/**
 * matcher の無い `PostToolUse` と `PostToolUseFailure` のフックを1つずつ登録する。
 * どちらも、外部由来の印（`ExternalToolMark`）へサブエージェントの中の呼び出しも含めてツール名を渡し、
 * メインの呼び出しでは見届けた設定（{@link confirmedSettingEvents}）を流し、
 * `hookClock` に控えのあるツールでは PreToolUse のフックからツールが走り始めるまでの所要を `diagnose` へ渡す。
 * Claude Code はこのフックが返るのを待ってからツールの結果をモデルへ渡す（`updatedToolOutput` で結果を差し替えられる）ので、
 * 印は結果がモデルへ届くより先に立つ。
 */
export function postToolUseHooks({
  onEvent,
  externalToolMark,
  hookClock,
  diagnose,
}: PostToolUseHookPorts): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const observe = (
    input: BaseHookInput & { readonly tool_name: string; readonly tool_use_id: string },
    hook: ToolHookDurationLap["hook"],
    toolMs?: number,
  ): void => {
    externalToolMark.observeTool(input.tool_name)
    const inSubagent = isInSubagent(input)
    if (!inSubagent) {
      confirmedSettingEvents(input).forEach(onEvent)
    }
    const toolUseId = parseToolUseId(input.tool_use_id)
    if (input.agent_id !== undefined && toolUseId !== undefined) {
      onEvent({
        kind: "workflow-step-finished",
        agentId: input.agent_id,
        toolUseId,
        failed: hook === "PostToolUseFailure",
      })
    }
    if (toolMs === undefined) {
      return
    }
    const lap = hookClock.finished(input.tool_use_id, toolMs)
    if (lap.kind === "measured") {
      diagnose({
        flow: "tool-hook-duration",
        tool: toolHookDurationTool(input.tool_name),
        inSubagent,
        hook,
        beforeToolMs: lap.beforeToolMs,
        toolMs,
      })
    }
  }
  return {
    PostToolUse: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name === "PostToolUse") {
              observe(input, "PostToolUse", input.duration_ms)
            }
            return {}
          },
        ],
      },
    ],
    PostToolUseFailure: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name === "PostToolUseFailure") {
              observe(input, "PostToolUseFailure", input.duration_ms)
            }
            return {}
          },
        ],
      },
    ],
  }
}
