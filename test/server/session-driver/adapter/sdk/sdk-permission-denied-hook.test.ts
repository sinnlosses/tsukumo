import { describe, expect, it } from "vitest"

import { permissionDeniedHooks } from "../../../../../src/server/session-driver/adapter/sdk/sdk-permission-denied-hook.ts"
import type { DeniedCall } from "../../../../../src/server/session-driver/core/denial-grant.ts"

describe("permissionDeniedHooks", () => {
  it("拒否の入力とサブエージェントの id を渡し、retry を返さない", async () => {
    const denied: DeniedCall[] = []
    const hook = permissionDeniedHooks((call) => denied.push(call)).PermissionDenied?.[0]?.hooks[0]

    const output = await hook?.(
      {
        session_id: "s-1",
        transcript_path: "/tmp/tsukumo-test/fake.jsonl",
        cwd: "/tmp/tsukumo-test",
        hook_event_name: "PermissionDenied",
        tool_name: "Write",
        tool_input: { file_path: "/tmp/tsukumo-test/outside.txt" },
        tool_use_id: "toolu_denied",
        reason: "Classifier unavailable",
        agent_id: "agent-1",
        agent_type: "workflow-subagent",
      },
      "toolu_denied",
      { signal: new AbortController().signal },
    )

    expect(output).toEqual({})
    expect(denied).toEqual([
      {
        toolUseId: "toolu_denied",
        toolName: "Write",
        input: { file_path: "/tmp/tsukumo-test/outside.txt" },
        reason: "Classifier unavailable",
        agentId: "agent-1",
      },
    ])
  })
})
