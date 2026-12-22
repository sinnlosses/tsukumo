import { describe, expect, it } from "vitest"

import {
  judgeEditAgainstMissingPlan,
  judgeImplementerStop,
  judgeToolAgainstGate,
  judgeWorkflowPhaseIds,
} from "../../../../src/server/work-plan/core/work-plan-gate.ts"
import { createWorkPlanReview } from "../../../../src/server/work-plan/core/work-plan-review.ts"
import type { LatestWorkPlan } from "../../../../src/shared/session/work-plan.ts"

describe("judgeEditAgainstMissingPlan", () => {
  it.each(["Edit", "Write"])(
    "メインの %s は拒み、work_plan を current: 0 で先に渡すよう言う",
    (toolName) => {
      const verdict = judgeEditAgainstMissingPlan(toolName, false, "/repo/src/a.ts")

      expect(verdict.kind).toBe("deny")
      if (verdict.kind === "deny") {
        expect(verdict.reason).toContain("work_plan")
        expect(verdict.reason).toContain("current: 0")
      }
    },
  )

  it("filePath が無い Write は拒む", () => {
    expect(judgeEditAgainstMissingPlan("Write", false, undefined).kind).toBe("deny")
  })

  it.each([
    "Bash",
    "Agent",
    "SendMessage",
    "NotebookEdit",
    "Read",
    "Grep",
    "Glob",
    "ToolSearch",
    "mcp__tsukumo__speak",
  ])("メインの %s は通す", (toolName) => {
    expect(judgeEditAgainstMissingPlan(toolName, false, "/repo/src/a.ts").kind).toBe("allow")
  })

  it.each(["Edit", "Write"])("サブエージェントの中の %s は通す", (toolName) => {
    expect(judgeEditAgainstMissingPlan(toolName, true, "/repo/src/a.ts").kind).toBe("allow")
  })

  it("自動メモリの保存先への書き込みは通す", () => {
    expect(
      judgeEditAgainstMissingPlan("Write", false, "/Users/x/.claude/projects/-a-b/memory/note.md")
        .kind,
    ).toBe("allow")
  })

  it.each([
    "/Users/x/.claude/projects/-a-b/memory/../../settings.json",
    "/repo/projects/a/memory/x.md",
    "/Users/x/.claude/projects/a/other/x.md",
  ])("メモリに似て外れるパス %s は拒む", (filePath) => {
    expect(judgeEditAgainstMissingPlan("Write", false, filePath).kind).toBe("deny")
  })
})

describe("judgeToolAgainstGate", () => {
  it.each([
    "Read",
    "Grep",
    "Glob",
    "ToolSearch",
    "mcp__tsukumo__speak",
    "mcp__tsukumo__work_plan",
    "mcp__tsukumo__report",
  ])("メインの %s は通す", (toolName) => {
    expect(judgeToolAgainstGate(toolName, false, "").kind).toBe("allow")
  })

  it.each(["Bash", "Edit", "Write", "Agent", "SendMessage", "TaskStop", "mcp__other__speak"])(
    "メインの %s は拒む",
    (toolName) => {
      expect(judgeToolAgainstGate(toolName, false, "").kind).toBe("deny")
    },
  )

  it("サブエージェントの中は何でも通す", () => {
    expect(judgeToolAgainstGate("Bash", true, "").kind).toBe("allow")
  })

  it("拒否文の末尾に帯の位置を足し、位置が空なら足さない", () => {
    const bare = judgeToolAgainstGate("Bash", false, "")
    const withPosition = judgeToolAgainstGate(
      "Bash",
      false,
      "プログレスバーの今のフェーズは 3/4 架空のフェーズ。",
    )

    expect(bare.kind === "deny" && withPosition.kind === "deny").toBe(true)
    if (bare.kind === "deny" && withPosition.kind === "deny") {
      expect(withPosition.reason).toBe(
        `${bare.reason}プログレスバーの今のフェーズは 3/4 架空のフェーズ。`,
      )
    }
  })
})

const plan: LatestWorkPlan = {
  kind: "planned",
  phases: ["計画", "実装1", "実装2", "レビュー", "振り返り"],
  phaseIds: ["plan", "impl-1", "impl-2", "accept", "retrospect"],
  current: 1,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "range", first: 1, count: 2 },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
}

describe("judgeImplementerStop", () => {
  // 設計・レビューのフェーズも委譲の範囲に入るワークプラン。
  const wide: LatestWorkPlan = {
    ...plan,
    phases: ["設計", "実装1", "実装2", "レビュー"],
    phaseIds: ["design", "impl-1", "impl-2", "review"],
    current: 0,
    delegatedRange: { kind: "range", first: 0, count: 4 },
  }

  it("一度止められたあとの終わりは通す", () => {
    expect(judgeImplementerStop("impl-1", plan, true, false).kind).toBe("allow")
  })

  it("stopped を申告済みの agent は止めない", () => {
    expect(judgeImplementerStop("impl-1", plan, false, true).kind).toBe("allow")
  })

  it("途中の agent は、残りの impl- のフェーズの id だけを添えて止める", () => {
    const verdict = judgeImplementerStop("impl-1", { ...wide, current: 2 }, false, false)

    expect(verdict.kind).toBe("block")
    if (verdict.kind === "block") {
      expect(verdict.reason).toContain('["impl-2"]')
    }
  })

  it("全部の impl- が済んでいれば、後ろのフェーズが残っていても終われる", () => {
    expect(judgeImplementerStop("impl-2", { ...wide, current: 3 }, false, false).kind).toBe("allow")
  })

  it.each(["design", "review"])(
    "%s の役の agent は、impl- が残っていても止めない",
    (agentPhaseTitle) => {
      expect(judgeImplementerStop(agentPhaseTitle, wide, false, false).kind).toBe("allow")
    },
  )

  it("実装の範囲の外の agent は止めない", () => {
    const narrow: LatestWorkPlan = {
      ...plan,
      delegatedRange: { kind: "range", first: 1, count: 1 },
    }

    expect(judgeImplementerStop("impl-2", narrow, false, false).kind).toBe("allow")
  })
})

describe("judgeWorkflowPhaseIds", () => {
  it("並びが一致すれば通す（{ id, name } の形でも）", () => {
    expect(
      judgeWorkflowPhaseIds(
        "Workflow",
        {
          args: {
            phaseIds: [
              { id: "plan", name: "計画" },
              "impl-1",
              "impl-2",
              { id: "accept", name: "レビュー" },
              "retrospect",
            ],
          },
        },
        false,
        plan,
      ).kind,
    ).toBe("allow")
  })

  it("並びが違えば、正しい並びを添えて拒む", () => {
    const verdict = judgeWorkflowPhaseIds(
      "Workflow",
      { args: { phaseIds: ["impl-1", "accept"] } },
      false,
      plan,
    )

    expect(verdict.kind).toBe("deny")
    if (verdict.kind === "deny") {
      expect(verdict.reason).toContain('["plan","impl-1","impl-2","accept","retrospect"]')
    }
  })

  it("phaseIds が無い起動は通す", () => {
    expect(judgeWorkflowPhaseIds("Workflow", { args: { taskId: "T" } }, false, plan).kind).toBe(
      "allow",
    )
  })
})

describe("judgeWorkflowPhaseIds（isolated の起動）", () => {
  const mainPlan = (phases: object): LatestWorkPlan => {
    const review = createWorkPlanReview()
    review.judge({ phases, current: 0 })
    return review.latestPlan()
  }
  const groupMain = mainPlan([
    [
      { id: "T-a", name: "架空のタスクA" },
      { id: "T-b", name: "架空のタスクB" },
    ],
  ])
  const launchArgs = {
    isolated: true,
    taskId: "T-a",
    phaseIds: ["impl-1"],
    workPlan: { phases: [{ id: "impl-1", name: "架空の実装" }], current: 0 },
  }
  const judge = (args: object, main = groupMain, running: readonly string[] = []) =>
    judgeWorkflowPhaseIds("Workflow", { args }, false, main, running)

  it("4条件を満たす起動は通す", () => {
    expect(judge(launchArgs).kind).toBe("allow")
  })

  it.each([
    ["並列のフェーズに taskId が無い", { ...launchArgs, taskId: "T-z" }, groupMain, []],
    [
      "taskId のフェーズが並列でない",
      launchArgs,
      mainPlan([{ id: "T-a", name: "架空のタスクA" }]),
      [],
    ],
    ["ワークプランが無い", launchArgs, createWorkPlanReview().latestPlan(), []],
    [
      "phaseIds に impl- の id が無い",
      {
        ...launchArgs,
        phaseIds: ["accept"],
        workPlan: { phases: [{ id: "accept", name: "架空の受け入れ" }], current: 0 },
      },
      groupMain,
      [],
    ],
    ["同じタスクのレーンが走っている", launchArgs, groupMain, ["T-a"]],
    ["workPlan が検査を通らない", { ...launchArgs, workPlan: {} }, groupMain, []],
    [
      "workPlan の並びが phaseIds と違う",
      { ...launchArgs, phaseIds: ["impl-1", "impl-2"] },
      groupMain,
      [],
    ],
  ] as const)(
    "%s起動は、tw plan-phases の JSON を指定し直すよう案内して拒む",
    (_name, args, main, running) => {
      const verdict = judge(args, main, running)

      expect(verdict.kind).toBe("deny")
      if (verdict.kind === "deny") {
        expect(verdict.reason).toContain("tw plan-phases")
        expect(verdict.reason).toContain("workPlan")
        expect(verdict.reason).toContain("phaseIds")
      }
    },
  )

  it("isolated でない起動とサブエージェントの中の起動は、今の照合のまま", () => {
    expect(judge({ taskId: "T-a", phaseIds: ["impl-1"] }).kind).toBe("allow")
    expect(
      judgeWorkflowPhaseIds("Workflow", { args: { ...launchArgs, taskId: "T-z" } }, true, groupMain)
        .kind,
    ).toBe("allow")
  })
})
