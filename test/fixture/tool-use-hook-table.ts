// `preToolUseHooks`・`postToolUseHooks` の表を、Claude Code と同じく matcher でツールに当てて走らせる。

import type {
  HookCallbackMatcher,
  HookEvent,
  HookInput,
  PostToolUseHookInput,
} from "@anthropic-ai/claude-agent-sdk"

import { matcherHits } from "../../src/server/session-driver/adapter/sdk/hook-matcher.ts"
import {
  postToolUseHooks,
  type PostToolUseHookPorts,
} from "../../src/server/session-driver/adapter/sdk/sdk-post-tool-use-hook.ts"
import {
  preToolUseHooks,
  type PreToolUseHookPorts,
} from "../../src/server/session-driver/adapter/sdk/sdk-pre-tool-use-hook.ts"
import { createExternalToolMark } from "../../src/server/session-driver/core/external-tool-mark.ts"
import { createToolHookClock } from "../../src/server/session-driver/core/tool-hook-clock.ts"

export type PreToolUseSetup = PreToolUseHookPorts & {
  /** 入力の `permission_mode`。渡さなければ入力に欄を付けない。 */
  readonly permissionMode?: string
}

/**
 * 渡さなかった口を既定（印は下り、差し替えず、時計は 0、出来事は捨てる、一度だけの許可は無い、
 * `phase_result` の行き先は `latestPlan` の並びのメイン、起動とレーンの呼び出しは預けない）で埋めた `preToolUseHooks` の表。
 */
export function preTable(
  setup: Partial<PreToolUseSetup>,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const latestPlan = setup.latestPlan ?? (() => ({ kind: "none" }) as const)
  return preToolUseHooks({
    gateRaised: () => false,
    bandPosition: () => "",
    gateLaneTaskIds: () => [],
    externalToolMark: createExternalToolMark(),
    rewriteBash: () => Promise.resolve(undefined),
    hookClock: createToolHookClock(() => 0),
    onEvent: () => {},
    latestPlan,
    workflowAgentPhase: () => undefined,
    routePhaseResult: () => {
      const plan = latestPlan()
      return { kind: "main", phaseIds: plan.kind === "planned" ? plan.phaseIds : [] }
    },
    holdLaneCall: () => {},
    holdLaunch: () => {},
    runningLaneTaskIds: () => [],
    reviewByGrant: () => "pass",
    ...setup,
  })
}

/** そのツールに当たった PreToolUse のフックを並べて走らせ、Claude Code と同じく返り値を畳む（`deny` が勝つ）。 */
export async function runPreToolUse(
  toolName: string,
  toolInput: unknown,
  agentId?: string,
  setup: Partial<PreToolUseSetup> = {},
  agentType?: string,
): Promise<unknown> {
  const outputs = await runMatched(preTable(setup), "PreToolUse", {
    ...BASE_INPUT,
    hook_event_name: "PreToolUse",
    tool_name: toolName,
    tool_input: toolInput,
    tool_use_id: TOOL_USE_ID,
    ...(setup.permissionMode === undefined ? {} : { permission_mode: setup.permissionMode }),
    ...(agentId === undefined ? {} : { agent_id: agentId }),
    ...(agentType === undefined ? {} : { agent_type: agentType }),
  })
  return outputs.find(isDeny) ?? outputs.find(isNonEmpty) ?? {}
}

type PostToolUseExtra = Partial<
  Pick<PostToolUseHookInput, "duration_ms" | "effort" | "permission_mode">
>

/** 結果のフック（`PostToolUse`、`failed` なら `PostToolUseFailure`）を、当たる matcher の分だけ走らせる。 */
export async function runPostToolUse(
  toolName: string,
  agentId: string | undefined,
  setup: Partial<PostToolUseHookPorts>,
  extra: PostToolUseExtra = {},
  failed = false,
): Promise<void> {
  const table = postToolUseHooks({
    onEvent: () => {},
    externalToolMark: createExternalToolMark(),
    hookClock: createToolHookClock(() => 0),
    diagnose: () => {},
    ...setup,
  })
  const common = {
    ...BASE_INPUT,
    tool_name: toolName,
    tool_input: {},
    tool_use_id: TOOL_USE_ID,
    ...(agentId === undefined ? {} : { agent_id: agentId }),
    ...extra,
  }
  await (failed
    ? runMatched(table, "PostToolUseFailure", {
        ...common,
        hook_event_name: "PostToolUseFailure",
        error: "架空の失敗",
      })
    : runMatched(table, "PostToolUse", {
        ...common,
        hook_event_name: "PostToolUse",
        tool_response: "架空の結果",
      }))
}

const TOOL_USE_ID = "t-1"

const BASE_INPUT = {
  session_id: "s-1",
  transcript_path: "/tmp/tsukumo-test/fake.jsonl",
  cwd: "/tmp/tsukumo-test",
} as const

async function runMatched(
  table: Partial<Record<HookEvent, HookCallbackMatcher[]>>,
  event: HookEvent,
  input: HookInput & { readonly tool_name: string; readonly tool_use_id: string },
): Promise<readonly unknown[]> {
  const hooks = (table[event] ?? [])
    .filter((entry) => matcherHits(entry, input.tool_name))
    .flatMap((entry) => entry.hooks)
  return Promise.all(
    hooks.map((hook) => hook(input, input.tool_use_id, { signal: new AbortController().signal })),
  )
}

function isDeny(output: unknown): boolean {
  return (
    typeof output === "object" &&
    output !== null &&
    "hookSpecificOutput" in output &&
    typeof output.hookSpecificOutput === "object" &&
    output.hookSpecificOutput !== null &&
    "permissionDecision" in output.hookSpecificOutput &&
    output.hookSpecificOutput.permissionDecision === "deny"
  )
}

function isNonEmpty(output: unknown): boolean {
  return typeof output === "object" && output !== null && Object.keys(output).length > 0
}
