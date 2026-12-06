// SDK のフックの入力の読み取りと、ツールの判定（`ToolVerdict`）からフックの出力への写し。

import type { BaseHookInput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk"

import { isEffortLevel, isPermissionMode } from "../../../../shared/session/run-setting-value.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { ToolVerdict } from "../../../core/tool-verdict.ts"

export function isInSubagent(input: BaseHookInput): boolean {
  return input.agent_id !== undefined
}

/**
 * フック入力の `effort.level` と `permission_mode` を、見届けた設定（`setting-confirmed`）にする。
 * 知らない値と、無いもの（effort に対応しないモデルでは `effort` ごと来ない）は出さない。
 */
export function confirmedSettingEvents(input: BaseHookInput): readonly SessionEvent[] {
  const level = input.effort?.level
  const mode = input.permission_mode
  return [
    ...(level !== undefined && isEffortLevel(level)
      ? [{ kind: "setting-confirmed", setting: "effort", value: level } as const]
      : []),
    ...(mode !== undefined && isPermissionMode(mode)
      ? [{ kind: "setting-confirmed", setting: "permissionMode", value: mode } as const]
      : []),
  ]
}

/** 許可の判定を `canUseTool` へ回す出力。`updatedInput` を渡せば入力の差し替えも一緒に返す。 */
export function toAskOutput(updatedInput?: Readonly<Record<string, unknown>>): SyncHookJSONOutput {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      ...(updatedInput === undefined ? {} : { updatedInput: { ...updatedInput } }),
    },
  }
}

export function toPreToolUseOutput(verdict: ToolVerdict): SyncHookJSONOutput {
  switch (verdict.kind) {
    case "allow":
      return {}
    case "deny":
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: verdict.reason,
        },
      }
    case "rewrite":
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          ...(verdict.allow === true ? { permissionDecision: "allow" as const } : {}),
          updatedInput: verdict.input,
        },
      }
  }
}
