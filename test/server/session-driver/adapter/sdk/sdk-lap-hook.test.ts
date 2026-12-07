import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  runLapHook,
  withLapHook,
} from "../../../../../src/server/session-driver/adapter/sdk/sdk-lap-hook.ts"
import type { WorkflowTwResult } from "../../../../../src/server/session-driver/adapter/sdk/sdk-workflow-tw.ts"
import type { WorkflowTwFailurePlace } from "../../../../../src/server/session-driver/core/session-driver.ts"
import { registeredHookPairs, workflowHookPairs } from "../../../../fixture/workflow-hooks-json.ts"

function ok(stdout: string): WorkflowTwResult {
  return { kind: "ok", stdout }
}

const SUBAGENT_START_INPUT = {
  session_id: "s-1",
  transcript_path: "/tmp/tsukumo-test/fake.jsonl",
  cwd: "/tmp/tsukumo-test",
  hook_event_name: "SubagentStart",
  agent_id: "a-1",
  agent_type: "general-purpose",
}

const DENY = JSON.stringify({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny" },
})

async function callWith(
  run: (stdin: string) => Promise<WorkflowTwResult>,
  input: unknown,
  report: (place: WorkflowTwFailurePlace) => void = () => {},
): Promise<unknown> {
  const hooks = withLapHook({}, false, run, report)
  const matcher = hooks.SubagentStart?.[0]
  expect(matcher).toBeDefined()
  // @ts-expect-error テストでは最小の入力だけを渡す
  return matcher?.hooks[0]?.(input, "t-1", { signal: new AbortController().signal })
}

describe("withLapHook の hook", () => {
  it("SubagentStart の入力 JSON がそのまま子に渡り、結果は空", async () => {
    const received: string[] = []
    const result = await callWith(async (stdin) => {
      received.push(stdin)
      return ok("")
    }, SUBAGENT_START_INPUT)
    expect(result).toEqual({})
    expect(received.map((stdin) => JSON.parse(stdin))).toEqual([SUBAGENT_START_INPUT])
  })

  it("deny の形の出力でも結果は空で、子の出力を写さず、足跡も残さない", async () => {
    const reported: WorkflowTwFailurePlace[] = []
    const report = (place: WorkflowTwFailurePlace) => {
      reported.push(place)
    }
    expect(await callWith(async () => ok(DENY), SUBAGENT_START_INPUT, report)).toEqual({})
    expect(reported).toEqual([])
  })

  it.each([
    ["失敗", async () => ({ kind: "failed" }) satisfies WorkflowTwResult, "lap-hook-failed"],
    [
      "時間切れ",
      async () => ({ kind: "timed-out" }) satisfies WorkflowTwResult,
      "lap-hook-timed-out",
    ],
    [
      "起動できない",
      async () => ({ kind: "not-started" }) satisfies WorkflowTwResult,
      "lap-hook-not-started",
    ],
    [
      "例外",
      async (): Promise<WorkflowTwResult> => {
        throw new Error("boom")
      },
      "lap-hook-failed",
    ],
  ])("%sでも結果は空で、足跡が1件残る", async (_name, run, place) => {
    const reported: WorkflowTwFailurePlace[] = []
    const result = await callWith(run, SUBAGENT_START_INPUT, (reportedPlace) => {
      reported.push(reportedPlace)
    })
    expect(result).toEqual({})
    expect(reported).toEqual([place])
  })
})

describe("withLapHook", () => {
  const base = {
    PreToolUse: [{ matcher: "AskUserQuestion", hooks: [async () => ({})] }],
    Stop: [{ hooks: [async () => ({})] }],
  }
  const run = async () => ok("")

  it("載せるときは表を変えず、SubagentStart も足さない", () => {
    const merged = withLapHook(base, true, run, () => {})
    expect(merged).toBe(base)
    expect(merged.SubagentStart).toBeUndefined()
  })

  it("載せないときは SubagentStart・SubagentStop に matcher つきの1件を足し、PreToolUse など他のキーと元の表は変えない", () => {
    const merged = withLapHook(base, false, run, () => {})
    expect(merged.SubagentStart?.map((entry) => entry.matcher)).toEqual([
      "(^|:)(general-purpose|implementer|no-delegate|retrospector)$",
    ])
    expect(merged.SubagentStop?.map((entry) => entry.matcher)).toEqual([
      "(^|:)(acceptor|retrospector)$",
    ])
    expect(merged.PreToolUse).toBe(base.PreToolUse)
    expect(merged.Stop).toBe(base.Stop)
    expect(base).not.toHaveProperty("SubagentStart")
  })
})

describe("withLapHook と plugin の hooks.json", () => {
  it("新しい名前の実装役（plugin 名つき）で SubagentStart のフェーズが書かれ、レビュー役では書かれない", () => {
    const merged = withLapHook(
      {},
      false,
      async () => ok(""),
      () => {},
    )
    const start = new RegExp(merged.SubagentStart?.[0]?.matcher ?? "")
    expect(start.test("tsukumo-workflow:implementer")).toBe(true)
    expect(start.test("implementer")).toBe(true)
    expect(start.test("tsukumo-workflow:acceptor")).toBe(false)
  })

  it("載せないときの登録の組が、hooks.json の lap-hook の組と等しい", () => {
    const table = withLapHook(
      {},
      false,
      async () => ok(""),
      () => {},
    )
    expect(registeredHookPairs(table)).toEqual(workflowHookPairs("lap-hook"))
  })
})

describe("withLapHook の SubagentStop", () => {
  it("入力が子に渡り結果は空で、失敗すると足跡が残る", async () => {
    const input = {
      ...SUBAGENT_START_INPUT,
      hook_event_name: "SubagentStop",
      agent_type: "acceptor",
    }
    const received: string[] = []
    const reported: WorkflowTwFailurePlace[] = []
    const hooks = withLapHook(
      {},
      false,
      async (stdin) => {
        received.push(stdin)
        return { kind: "failed" }
      },
      (place) => {
        reported.push(place)
      },
    )
    // @ts-expect-error テストでは最小の入力だけを渡す
    const result = await hooks.SubagentStop?.[0]?.hooks[0]?.(input, "t-1", {
      signal: new AbortController().signal,
    })
    expect(result).toEqual({})
    expect(received.map((stdin) => JSON.parse(stdin))).toEqual([input])
    expect(reported).toEqual(["lap-hook-failed"])
  })
})

describe("runLapHook", () => {
  it("渡された tw のパスを lap-hook で起こし、標準入力を渡す", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tsukumo-lap-hook-"))
    try {
      const twPath = join(dir, "tw")
      await writeFile(twPath, '#!/bin/sh\nprintf "%s:" "$1"; cat\n')
      await chmod(twPath, 0o755)

      expect(await runLapHook(twPath, '{"a":1}')).toEqual({
        kind: "ok",
        stdout: 'lap-hook:{"a":1}',
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
