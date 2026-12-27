import { describe, expect, it } from "vitest"

import { matcherHits } from "../../../../../src/server/session-driver/adapter/sdk/hook-matcher.ts"
import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { createExternalToolMark } from "../../../../../src/server/session-driver/core/external-tool-mark.ts"
import { createToolHookClock } from "../../../../../src/server/session-driver/core/tool-hook-clock.ts"
import { createWorkPlanReview } from "../../../../../src/server/work-plan/core/work-plan-review.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { preTable, runPreToolUse } from "../../../../fixture/tool-use-hook-table.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

describe("preToolUseHooks（matcher で当てるツールを分ける）", () => {
  const entries = () =>
    (preTable({ planMissing: () => true }).PreToolUse ?? []).filter(
      (entry) => entry.matcher !== undefined,
    )
  const hitCount = (toolName: string) =>
    entries().filter((entry) => matcherHits(entry, toolName)).length

  it("matcher の無いフックはワークフロースクリプトの手順の1つだけ", () => {
    expect(preTable({ planMissing: () => true }).PreToolUse?.length).toBe(entries().length + 1)
  })

  it("Read・Grep・Glob・ToolSearch には、matcher のある PreToolUse のフックが当たらない", () => {
    expect(hitCount("Read")).toBe(0)
    expect(hitCount("Grep")).toBe(0)
    expect(hitCount("Glob")).toBe(0)
    expect(hitCount("ToolSearch")).toBe(0)
  })

  it("tsukumo のツールには、phase_result と speak のそれぞれのフックだけが当たる", () => {
    expect(hitCount("mcp__tsukumo__report")).toBe(0)
    expect(hitCount("mcp__tsukumo__phase_result")).toBe(1)
    expect(hitCount("mcp__tsukumo__speak")).toBe(1)
  })

  it("外部のツールには委譲ゲートと一度だけの許可の照合が当たり、Agent・Edit・Write にはそれぞれのフックも当たる。Bash の照合は差し替えのフックが兼ねる", () => {
    expect(hitCount("Bash")).toBe(2)
    expect(hitCount("Agent")).toBe(3)
    expect(hitCount("Edit")).toBe(3)
    expect(hitCount("Write")).toBe(3)
    expect(hitCount("WebFetch")).toBe(2)
    expect(hitCount("mcp__other__tool")).toBe(2)
    expect(hitCount("ReadMcpResource")).toBe(2)
  })

  it("委譲ゲートの matcher は、正規表現として組めて judgeToolAgainstGate と同じ名前に当たる", async () => {
    const raised = { gateRaised: () => true }
    expect(await runPreToolUse("WebFetch", {}, undefined, raised)).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    })
    expect(await runPreToolUse("Read", {}, undefined, raised)).toEqual({})
  })

  it("Read・Grep では、外部由来の印も所要の記録も PreToolUse では触らない", async () => {
    const mark = createExternalToolMark()
    const clock = createToolHookClock(() => 0)
    await runPreToolUse("Read", {}, undefined, { externalToolMark: mark, hookClock: clock })
    await runPreToolUse("Grep", {}, undefined, { externalToolMark: mark, hookClock: clock })
    expect(mark.allowsRemember()).toBe(true)
    expect(clock.finished("t-1", 0)).toEqual({ kind: "unseen" })
  })

  it("matcher の当て方の写しは、`,` と空白で区切った列も完全一致の列として扱う", () => {
    expect(matcherHits({ matcher: "Edit, Write" }, "Write")).toBe(true)
    expect(matcherHits({ matcher: "Edit, Write" }, "Edit")).toBe(true)
    expect(matcherHits({ matcher: "Edit, Write" }, "NotebookEdit")).toBe(false)
  })
})

describe("preToolUseHooks（Agent をバックグラウンドに固定し、委譲ゲートで作業のツールを拒む）", () => {
  const DENIED = {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: expect.stringContaining("work_plan"),
    },
  }
  const raised = { gateRaised: () => true }

  it("印が立っているあいだ、メインの作業のツールと Agent は拒む", async () => {
    expect(await runPreToolUse("Bash", { command: "ls" }, undefined, raised)).toEqual(DENIED)
    expect(await runPreToolUse("Agent", { prompt: "手順" }, undefined, raised)).toEqual(DENIED)
  })

  it("委譲ゲートで拒んだ呼び出しは、理由の名前と呼び手だけの出来事を流し、通した呼び出しは流さない", async () => {
    const events: SessionEvent[] = []
    const onEvent = (event: SessionEvent) => events.push(event)

    await runPreToolUse("Bash", { command: "架空のコマンド" }, undefined, { ...raised, onEvent })
    await runPreToolUse("Read", {}, undefined, { ...raised, onEvent })

    expect(events).toEqual([
      {
        kind: "gate-refused",
        source: "pre-tool-use",
        reason: "gate",
        role: "main",
        mode: "reject",
      },
    ])
  })

  it("印が立っていても、読み取り・tsukumo のツール・サブエージェントの中の呼び出しは通す", async () => {
    expect(await runPreToolUse("Read", {}, undefined, raised)).toEqual({})
    expect(await runPreToolUse("mcp__tsukumo__report", {}, undefined, raised)).toEqual({})
    expect(await runPreToolUse("Bash", {}, "sub-1", raised)).toEqual({})
  })

  it("返却を受けた CallReview の印に従い、受け付けた work_plan のあとは通す", async () => {
    const review = createCallReview()
    const plan = {
      phases: ["架空のフェーズA", "架空のフェーズB"],
      current: 0,
      phaseSummary: "",
      delegatedRange: { first: 0, count: 2 },
    }
    review.pass(requestEvent())
    review.judgeWorkPlan(plan)
    review.pass({ kind: "delegate-handed-back", delegate: checkedToolUseId("toolu_delegate") })

    expect(
      await runPreToolUse("Bash", {}, undefined, {
        gateRaised: review.gateRaised,
        bandPosition: review.bandPosition,
      }),
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining(
          "プログレスバーの今のフェーズは 本 1/2 架空のフェーズA。",
        ),
      },
    })
    review.judgeWorkPlan({ ...plan, current: 1, phaseSummary: "架空のまとめ。" })
    expect(await runPreToolUse("Bash", {}, undefined, { gateRaised: review.gateRaised })).toEqual(
      {},
    )
  })

  it("明示の run_in_background: false の Agent は updatedInput で true にし、allow を添える", async () => {
    expect(await runPreToolUse("Agent", { prompt: "手順", run_in_background: false })).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        updatedInput: { prompt: "手順", run_in_background: true },
      },
    })
  })

  it("run_in_background を省いた Agent は差し替えない", async () => {
    expect(await runPreToolUse("Agent", { prompt: "手順" })).toEqual({})
  })
})

describe("preToolUseHooks（work_plan の前に Edit・Write を拒む）", () => {
  const DENIED = {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: expect.stringContaining("work_plan"),
    },
  }
  const run = (
    toolName: string,
    toolInput: unknown,
    agentId: string | undefined,
    missing: boolean,
  ) => runPreToolUse(toolName, toolInput, agentId, { planMissing: () => missing })

  it("ワークプランが無いあいだ、メインの Edit・Write を拒む", async () => {
    expect(await run("Edit", { file_path: "/repo/a.ts" }, undefined, true)).toEqual(DENIED)
    expect(await run("Write", { file_path: "/repo/a.ts" }, undefined, true)).toEqual(DENIED)
  })

  it("無くても、Bash・Read・サブエージェントの中・メモリのパスは通す", async () => {
    expect(await run("Bash", { command: "ls" }, undefined, true)).toEqual({})
    expect(await run("Read", { file_path: "/repo/a.ts" }, undefined, true)).toEqual({})
    expect(await run("Write", { file_path: "/repo/a.ts" }, "sub-1", true)).toEqual({})
    expect(
      await run(
        "Write",
        { file_path: "/Users/x/.claude/projects/-a/memory/n.md" },
        undefined,
        true,
      ),
    ).toEqual({})
  })

  it("planMissing を渡さなければ掛けない（雑談モード）", async () => {
    expect(await runPreToolUse("Write", { file_path: "/repo/a.ts" })).toEqual({})
  })

  it("CallReview の実物で、request のあとは拒み、work_plan を受け付けたら通し、request で拒みに戻る", async () => {
    const review = createCallReview()
    const runWith = () =>
      runPreToolUse("Edit", { file_path: "/repo/a.ts" }, undefined, {
        planMissing: review.planMissing,
      })
    review.pass(requestEvent())
    expect(await runWith()).toEqual(DENIED)

    review.judgeWorkPlan({
      phases: ["架空のフェーズA", "架空のフェーズB"],
      current: 0,
      phaseSummary: "",
    })
    expect(await runWith()).toEqual({})

    review.pass(requestEvent("架空の次の依頼"))
    expect(await runWith()).toEqual(DENIED)
  })
})

describe("preToolUseHooks（Bash の command を短い出力の版へ差し替える）", () => {
  const shorten = (command: string): Promise<string | undefined> =>
    Promise.resolve(`rtk ${command}`)
  const rewriting = (toolName: string, toolInput: unknown, permissionMode = "default") =>
    runPreToolUse(toolName, toolInput, undefined, { rewriteBash: shorten, permissionMode })

  it("auto 以外の mode のメインの Bash は updatedInput で command を差し替え、permissionDecision は返さない", async () => {
    expect(await rewriting("Bash", { command: "git status" })).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { command: "rtk git status" },
      },
    })
  })

  it("permission_mode が auto のときは差し替えない", async () => {
    expect(await rewriting("Bash", { command: "git status" }, "auto")).toEqual({})
  })

  it("Bash 以外は差し替えず、委譲ゲートで拒むときは拒否が勝つ", async () => {
    expect(await rewriting("Read", { command: "git status" })).toEqual({})
    expect(
      await runPreToolUse("Bash", { command: "ls" }, undefined, {
        gateRaised: () => true,
        rewriteBash: shorten,
        permissionMode: "default",
      }),
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("work_plan"),
      },
    })
  })
})

describe("preToolUseHooks（メインの phase_result を拒む）", () => {
  const input = { phase: 1, count: 2, outcome: "finished" }

  it("メインの phase_result は、委譲ゲートの印が下りていても拒む", async () => {
    expect(await runPreToolUse("mcp__tsukumo__phase_result", input)).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("メインは呼ばない"),
      },
    })
  })

  it("委譲先の phase_result は通す", async () => {
    expect(
      await runPreToolUse("mcp__tsukumo__phase_result", input, "sub-1", {
        gateRaised: () => true,
      }),
    ).toEqual({})
  })

  it("写しにいる agent の phase・step の無い phase_result は、updatedInput でその agent のフェーズを step に補う", async () => {
    const review = createWorkPlanReview()
    review.pass(requestEvent())
    review.judge({
      phases: [
        { id: "plan", name: "架空の計画" },
        { id: "accept", name: "架空のレビュー" },
      ],
      current: 0,
    })

    expect(
      await runPreToolUse("mcp__tsukumo__phase_result", { outcome: "finished" }, "agent-1", {
        latestPlan: review.latestPlan,
        workflowAgentPhase: (agentId) => (agentId === "agent-1" ? "accept" : undefined),
      }),
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { outcome: "finished", step: "accept" },
      },
    })
  })

  it("stopped の phase_result を呼んだ agent は、ワークプランの審査に申告済みとして覚えられる", async () => {
    const review = createWorkPlanReview()

    await runPreToolUse(
      "mcp__tsukumo__phase_result",
      { outcome: "stopped", reason: "架空の理由" },
      "agent-1",
      { routePhaseResult: review.routePhaseResult },
    )

    expect(review.declaredStopped("agent-1")).toBe(true)
  })
})

describe("preToolUseHooks（レーン）", () => {
  const isolatedLaunch = {
    script: "架空のスクリプト",
    args: {
      isolated: true,
      taskId: "T-a",
      phaseIds: ["impl-1"],
      workPlan: { phases: [{ id: "impl-1", name: "架空の実装" }], current: 0 },
    },
  }
  const heldBy = async (input: unknown, agentId?: string): Promise<readonly string[]> => {
    const held: string[] = []
    const review = createWorkPlanReview()
    review.judge({
      phases: [
        [
          { id: "T-a", name: "架空のタスクA" },
          { id: "T-b", name: "架空のタスクB" },
        ],
      ],
      current: 0,
    })
    await runPreToolUse("Workflow", input, agentId, {
      latestPlan: review.latestPlan,
      holdLaunch: (toolUseId, launch) => {
        held.push(`${toolUseId}:${launch.taskId}`)
      },
    })
    return held
  }

  it("行き先が retry の phase_result は、同じ入力での打ち直しを求めて拒む", async () => {
    expect(
      await runPreToolUse("mcp__tsukumo__phase_result", { outcome: "finished" }, "agent-1", {
        routePhaseResult: () => ({ kind: "retry" }),
      }),
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: expect.stringContaining("同じ入力のまま"),
      },
    })
  })

  it("通したメインの isolated の起動だけを、呼び出しの ID で預ける", async () => {
    expect(await heldBy(isolatedLaunch)).toEqual(["t-1:T-a"])
    expect(await heldBy(isolatedLaunch, "agent-1")).toEqual([])
    expect(await heldBy({ ...isolatedLaunch, args: { taskId: "T-a" } })).toEqual([])
  })
})

describe("preToolUseHooks（ワークフロースクリプトの中の手順を出来事にする）", () => {
  const eventsOf = async (
    toolName: string,
    input: unknown,
    agentId?: string,
    agentType?: string,
  ): Promise<readonly SessionEvent[]> => {
    const events: SessionEvent[] = []
    await runPreToolUse(
      toolName,
      input,
      agentId,
      { onEvent: (event) => events.push(event) },
      agentType,
    )
    return events
  }

  it("agent_id のある呼び出しは、agent_type によらず、agentId とフックの入力の cwd を添え要約に使う欄だけに絞った入力で workflow-step-started にする", async () => {
    expect(
      await eventsOf(
        "Bash",
        { command: "架空のコマンド", description: "架空の説明" },
        "wf-agent-1",
        "tsukumo-workflow:implementer",
      ),
    ).toEqual([
      {
        kind: "workflow-step-started",
        agentId: "wf-agent-1",
        toolUseId: "t-1",
        name: "Bash",
        input: { command: "架空のコマンド" },
        cwd: "/tmp/tsukumo-test",
      },
    ])
    expect(
      await eventsOf(
        "Read",
        { file_path: "/架空/a.ts", limit: 10 },
        "wf-agent-2",
        "general-purpose",
      ),
    ).toEqual([
      {
        kind: "workflow-step-started",
        agentId: "wf-agent-2",
        toolUseId: "t-1",
        name: "Read",
        input: { file_path: "/架空/a.ts" },
        cwd: "/tmp/tsukumo-test",
      },
    ])
  })

  it("agent_id の無いメインの呼び出しは出来事にしない", async () => {
    expect(await eventsOf("Bash", { command: "ls" }, undefined, undefined)).toEqual([])
    expect(await eventsOf("Bash", { command: "ls" }, undefined, "general-purpose")).toEqual([])
  })
})

describe("preToolUseHooks の一度だけの許可の照合", () => {
  it("Bash は書き換えの前と後の入力で照らし、当たれば書き換えた入力のまま ask を返す", async () => {
    const reviewed: unknown[][] = []
    const output = await runPreToolUse("Bash", { command: "git status" }, undefined, {
      rewriteBash: () => Promise.resolve("rtk git status"),
      permissionMode: "default",
      reviewByGrant: (_toolName, inputs) => {
        reviewed.push([...inputs])
        return "ask"
      },
    })

    expect(reviewed).toEqual([[{ command: "git status" }, { command: "rtk git status" }]])
    expect(output).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        updatedInput: { command: "rtk git status" },
      },
    })
  })

  it("Bash 以外は照合のフックが ask を返し、外れたら何も返さない", async () => {
    const asked = await runPreToolUse(
      "Write",
      { file_path: "/tmp/tsukumo-test/a.txt" },
      undefined,
      {
        reviewByGrant: () => "ask",
      },
    )
    const passed = await runPreToolUse(
      "Write",
      { file_path: "/tmp/tsukumo-test/a.txt" },
      undefined,
      {
        reviewByGrant: () => "pass",
      },
    )

    expect(asked).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask" },
    })
    expect(passed).toEqual({})
  })
})
