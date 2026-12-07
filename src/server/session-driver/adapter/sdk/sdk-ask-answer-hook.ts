// `AskUserQuestion` の答えを PreToolUse の hook で待って返す。
// SDK では PermissionRequest の hook が `canUseTool` と競い、先に deny を返したほうが勝つ（プラグインの hook が問いを拒むと、画面で答える前に拒まれる）。
// PreToolUse が allow と `updatedInput`（答え）を返すと、PermissionRequest も `canUseTool` も経ずに答えがモデルへ届く。
//
// 同じ呼び出しに当たるほかの PreToolUse の hook は並んで走り、Claude Code は全部を待ってから deny を勝たせる。
// 並べたままだと、拒まれる問いにも利用者が答えてしまうので、表の hook のうち `AskUserQuestion` に当たるものはここが先に走らせ、拒まれなかったときだけ問いを出す。

import type {
  HookCallback,
  HookCallbackMatcher,
  HookEvent,
  HookInput,
  HookJSONOutput,
  PreToolUseHookInput,
} from "@anthropic-ai/claude-agent-sdk"
import { z } from "zod"

import type { AnswerResult, AskRequest } from "../../core/pending-answer.ts"
import { matcherHits } from "./hook-matcher.ts"

const ASK_TOOL = "AskUserQuestion"

/**
 * 答えを待つ hook の制限時間（秒）。
 * 利用者が席を外しても問いが残るよう長く取る。切れると Claude Code が呼び出しを拒み、`signal` が立って答え待ちも畳まれる。
 * 付けないと Claude Code の既定の 600 秒で切れる。callback の hook には上限の切り詰めが無く、ここで渡した値がそのまま効く。
 */
const ASK_ANSWER_TIMEOUT_SECONDS = 86_400

const decisionSchema = z.object({
  hookSpecificOutput: z.looseObject({
    permissionDecision: z.enum(["allow", "deny", "ask", "defer"]),
  }),
})

/**
 * `base` の PreToolUse のうち `AskUserQuestion` に当たる hook を、その呼び出しでは素通りにし、
 * 代わりに答えを待つ matcher を1つ足した表を返す。
 *
 * 足した hook は、`guards` と素通りにした hook を並べて走らせ、どれかが deny ならその出力、ask なら `canUseTool` へ回すその出力を返す。
 * どれも決めなければ `ask` で答え待ちの列に登録し、答えを allow と `updatedInput`、拒否を deny にして返す。
 */
export function withAskAnswer(
  base: Partial<Record<HookEvent, HookCallbackMatcher[]>>,
  guards: readonly HookCallback[],
  ask: (request: AskRequest) => Promise<AnswerResult>,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const matchers = base.PreToolUse ?? []
  const preceding = [
    ...guards,
    ...matchers.filter((entry) => matcherHits(entry, ASK_TOOL)).flatMap((entry) => entry.hooks),
  ]
  return {
    ...base,
    PreToolUse: [
      ...matchers.map((entry) =>
        matcherHits(entry, ASK_TOOL) ? { ...entry, hooks: entry.hooks.map(passOverAsk) } : entry,
      ),
      {
        matcher: ASK_TOOL,
        timeout: ASK_ANSWER_TIMEOUT_SECONDS,
        hooks: [answerHook(preceding, ask)],
      },
    ],
  }
}

function passOverAsk(hook: HookCallback): HookCallback {
  return (input, toolUseId, options) =>
    isAskInput(input) ? Promise.resolve({}) : hook(input, toolUseId, options)
}

function answerHook(
  preceding: readonly HookCallback[],
  ask: (request: AskRequest) => Promise<AnswerResult>,
): HookCallback {
  return async (input, toolUseId, options) => {
    if (!isAskInput(input)) {
      return {}
    }
    const outputs = await Promise.all(
      preceding.map((hook) => hook(input, toolUseId, options).catch(() => ({}))),
    )
    const decided =
      outputs.find((output) => decisionOf(output) === "deny") ??
      outputs.find((output) => decisionOf(output) === "ask")
    if (decided !== undefined) {
      return decided
    }
    const result = await ask({
      id: input.tool_use_id,
      toolName: ASK_TOOL,
      input: toolInputRecord(input.tool_input),
      signal: options.signal,
    })
    return result.behavior === "allow"
      ? {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "allow",
            updatedInput: result.updatedInput,
          },
        }
      : {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: result.message,
          },
        }
  }
}

function isAskInput(input: HookInput): input is PreToolUseHookInput {
  return input.hook_event_name === "PreToolUse" && input.tool_name === ASK_TOOL
}

function decisionOf(output: HookJSONOutput): string {
  const parsed = decisionSchema.safeParse(output)
  return parsed.success ? parsed.data.hookSpecificOutput.permissionDecision : "none"
}

function toolInputRecord(toolInput: unknown): Readonly<Record<string, unknown>> {
  const parsed = z.record(z.string(), z.unknown()).safeParse(toolInput)
  return parsed.success ? parsed.data : {}
}
