import type { HookInput } from "@anthropic-ai/claude-agent-sdk"
import { describe, expect, it } from "vitest"

import { implementerStopHooks } from "../../../../../src/server/session-driver/adapter/sdk/sdk-implementer-stop-hook.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import type { LatestWorkPlan } from "../../../../../src/shared/session/work-plan.ts"

const plan: LatestWorkPlan = {
  kind: "planned",
  phases: ["計画", "実装1", "レビュー"],
  phaseIds: ["plan", "impl-1", "accept"],
  current: 1,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "range", first: 1, count: 1 },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
}

function stopInput(agentId: string): HookInput {
  return {
    hook_event_name: "SubagentStop",
    session_id: "s1",
    transcript_path: "/t.jsonl",
    cwd: "/repo",
    agent_id: agentId,
    agent_transcript_path: "/a.jsonl",
    agent_type: "general-purpose",
    stop_hook_active: false,
  }
}

async function run(
  phaseOf: (agentId: string) => string | undefined,
  latestPlan: (agentId?: string) => LatestWorkPlan = () => plan,
  agentId = "a1",
) {
  let recorded = 0
  const events: SessionEvent[] = []
  const hook = implementerStopHooks(
    {
      latestPlan,
      workflowAgentPhase: phaseOf,
      declaredStopped: (id) => id === "stopped-agent",
    },
    () => {
      recorded += 1
    },
    (event) => events.push(event),
  ).SubagentStop?.[0]?.hooks[0]
  const result = await hook?.(stopInput(agentId), undefined, {
    signal: new AbortController().signal,
  })
  return { result, recorded, events }
}

describe("implementerStopHooks", () => {
  it("写しに無い agent は記録しない", async () => {
    expect(await run(() => undefined)).toEqual({ result: {}, recorded: 0, events: [] })
  })

  it("写しにあり、実装の範囲の最後のフェーズまで申告していない agent は、止めずに1件記録し、理由の名前だけの出来事を流す", async () => {
    expect(await run(() => "impl-1")).toEqual({
      result: {},
      recorded: 1,
      events: [
        {
          kind: "gate-refused",
          source: "stop",
          reason: "implementer-stop-unreported",
          role: "delegate",
          mode: "reject",
        },
      ],
    })
  })

  it("stopped を申告済みの agent は記録しない", async () => {
    expect(await run(() => "impl-1", undefined, "stopped-agent")).toEqual({
      result: {},
      recorded: 0,
      events: [],
    })
  })

  it("レーンの実装役は、そのレーンのワークプランで判定して記録する", async () => {
    const lanePlan: LatestWorkPlan = {
      ...plan,
      phases: ["架空の実装1", "架空の実装2", "架空の受け入れ"],
      phaseIds: ["impl-1", "impl-2", "accept"],
      current: 0,
      delegatedRange: { kind: "range", first: 0, count: 2 },
    }
    const done = await run(
      () => "impl-1",
      (agentId) => (agentId === "lane-agent" ? lanePlan : { ...plan, current: 3 }),
      "other-agent",
    )
    const lane = await run(
      () => "impl-1",
      (agentId) => (agentId === "lane-agent" ? lanePlan : { ...plan, current: 3 }),
      "lane-agent",
    )

    expect([done.recorded, lane.recorded]).toEqual([0, 1])
  })
})
