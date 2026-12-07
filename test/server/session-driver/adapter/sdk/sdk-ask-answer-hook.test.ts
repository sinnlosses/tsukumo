import type { HookCallback, HookCallbackMatcher, HookEvent } from "@anthropic-ai/claude-agent-sdk"
import { describe, expect, it, vi } from "vitest"

import { matcherHits } from "../../../../../src/server/session-driver/adapter/sdk/hook-matcher.ts"
import { withAskAnswer } from "../../../../../src/server/session-driver/adapter/sdk/sdk-ask-answer-hook.ts"
import {
  type AnswerResult,
  type AskRequest,
  createPendingAnswerQueue,
} from "../../../../../src/server/session-driver/core/pending-answer.ts"
import type { PendingAsk } from "../../../../../src/shared/session-driver/pending-ask.ts"

/** プラグインの開始の確認と同じ形の問い（文は架空の写し）。 */
const START_QUESTION =
  "This scan may take a while and may use a significant number of tokens. " +
  "You will need to leave Claude Code open while the scan completes. " +
  "Are you sure you want to continue?"

const ASK_INPUT = {
  questions: [
    {
      question: START_QUESTION,
      header: "Scan",
      multiSelect: false,
      options: [
        { label: "Yes", description: "架空の説明" },
        { label: "No", description: "架空の説明" },
      ],
    },
  ],
}

const BRIEF = {
  header: "Scan",
  whyAsk: "架空の理由。",
  facts: [{ text: "架空の事実。", basis: "checked" as const }],
  options: ["Yes", "No"].map((label) => ({ label, irreversible: false, figures: [] })),
}

const DENY = {
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: "架空の拒否",
  },
} as const

/** 問いを常に拒む PermissionRequest の hook（プラグインの `unanswered` と同じ向き）。 */
const permissionRequestDeny: HookCallbackMatcher = {
  matcher: "AskUserQuestion",
  hooks: [
    async () => ({
      hookSpecificOutput: {
        hookEventName: "PermissionRequest",
        decision: { behavior: "deny", message: "架空の時間切れ" },
      },
    }),
  ],
}

function inputOf(toolName: string, toolInput: unknown = ASK_INPUT) {
  return {
    session_id: "s-1",
    transcript_path: "/tmp/tsukumo-test/fake.jsonl",
    cwd: "/tmp/tsukumo-test",
    hook_event_name: "PreToolUse" as const,
    tool_name: toolName,
    tool_input: toolInput,
    tool_use_id: "toolu_q",
  }
}

/** Claude Code と同じく、当たる matcher の hook を並べて走らせ、deny を勝たせて畳む。 */
async function runPreToolUse(
  table: Partial<Record<HookEvent, HookCallbackMatcher[]>>,
  toolName: string,
  signal: AbortSignal = new AbortController().signal,
): Promise<unknown> {
  const input = inputOf(toolName)
  const outputs = await Promise.all(
    (table.PreToolUse ?? [])
      .filter((entry) => matcherHits(entry, toolName))
      .flatMap((entry) => entry.hooks)
      .map((hook) => hook(input, input.tool_use_id, { signal })),
  )
  const decisions = outputs.filter((output) => Object.keys(output).length > 0)
  return (
    decisions.find(
      (output) =>
        "hookSpecificOutput" in output &&
        output.hookSpecificOutput?.hookEventName === "PreToolUse" &&
        output.hookSpecificOutput.permissionDecision === "deny",
    ) ??
    decisions[0] ??
    {}
  )
}

function counted(output: Awaited<ReturnType<HookCallback>>) {
  return vi.fn<HookCallback>(async () => output)
}

describe("withAskAnswer", () => {
  it("問いを常に拒む PermissionRequest の hook があっても、問いは答え待ちに出て、答えが allow と updatedInput で返る", async () => {
    const changes: (readonly PendingAsk[])[] = []
    const queue = createPendingAnswerQueue({
      granted: () => false,
      onChange: (pending) => changes.push(pending),
      onAnswered: () => {},
    })
    queue.holdBrief([BRIEF])
    const base = { PermissionRequest: [permissionRequestDeny] }
    const table = withAskAnswer(base, [], queue.ask)

    const decided = runPreToolUse(table, "AskUserQuestion")
    await vi.waitFor(() => {
      expect(queue.list().map((pending) => pending.kind)).toEqual(["question"])
    })
    expect(changes).toHaveLength(1)
    queue.answer("toolu_q", { kind: "answers", answers: [{ kind: "chosen", labels: ["Yes"] }] })

    expect(await decided).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        updatedInput: { ...ASK_INPUT, answers: { [START_QUESTION]: "Yes" } },
      },
    })
    expect(table.PermissionRequest).toBe(base.PermissionRequest)
  })

  it("表の hook か guards が拒むときは問いを出さずにその出力を返し、表の hook は1回だけ走る", async () => {
    const tableDeny = counted(DENY)
    const ask = vi.fn<(request: AskRequest) => Promise<AnswerResult>>()
    const fromTable = withAskAnswer({ PreToolUse: [{ hooks: [tableDeny] }] }, [], ask)
    const fromGuard = withAskAnswer({}, [counted(DENY)], ask)

    expect(await runPreToolUse(fromTable, "AskUserQuestion")).toEqual(DENY)
    expect(await runPreToolUse(fromGuard, "AskUserQuestion")).toEqual(DENY)
    expect(tableDeny).toHaveBeenCalledTimes(1)
    expect(ask).not.toHaveBeenCalled()
  })

  it("表の hook が ask を返すときは問いを登録せずに ask を返し、canUseTool へ回す", async () => {
    const askOutput = {
      hookSpecificOutput: {
        hookEventName: "PreToolUse" as const,
        permissionDecision: "ask" as const,
      },
    }
    const ask = vi.fn<(request: AskRequest) => Promise<AnswerResult>>()
    const table = withAskAnswer(
      { PreToolUse: [{ matcher: "AskUserQuestion", hooks: [counted(askOutput)] }] },
      [],
      ask,
    )

    expect(await runPreToolUse(table, "AskUserQuestion")).toEqual(askOutput)
    expect(ask).not.toHaveBeenCalled()
  })

  it("拒否の答えと中断は deny と理由の文で返る", async () => {
    const queue = createPendingAnswerQueue({
      granted: () => false,
      onChange: () => {},
      onAnswered: () => {},
    })
    const table = withAskAnswer({}, [], queue.ask)

    queue.holdBrief([BRIEF])
    const denied = runPreToolUse(table, "AskUserQuestion")
    await vi.waitFor(() => {
      expect(queue.list()).toHaveLength(1)
    })
    queue.answer("toolu_q", { kind: "deny" })
    expect(await denied).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: "deny",
        permissionDecisionReason: "利用者が実行を許可しなかった",
      },
    })

    queue.holdBrief([BRIEF])
    const controller = new AbortController()
    const aborted = runPreToolUse(table, "AskUserQuestion", controller.signal)
    await vi.waitFor(() => {
      expect(queue.list()).toHaveLength(1)
    })
    controller.abort()
    expect(await aborted).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } })
    expect(queue.list()).toEqual([])
  })

  it("AskUserQuestion 以外のツールでは表の hook がそのまま走り、問いを登録しない", async () => {
    const tableDeny = counted(DENY)
    const ask = vi.fn<(request: AskRequest) => Promise<AnswerResult>>()
    const table = withAskAnswer({ PreToolUse: [{ hooks: [tableDeny] }] }, [counted(DENY)], ask)

    expect(await runPreToolUse(table, "Bash")).toEqual(DENY)
    expect(tableDeny).toHaveBeenCalledTimes(1)
    expect(ask).not.toHaveBeenCalled()
  })

  it("答えを待つ matcher は制限時間を明示する", () => {
    const table = withAskAnswer({}, [], vi.fn<(request: AskRequest) => Promise<AnswerResult>>())

    expect(table.PreToolUse?.at(-1)).toMatchObject({ matcher: "AskUserQuestion", timeout: 86_400 })
  })
})
