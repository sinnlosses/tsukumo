import { describe, expect, it } from "vitest"

import {
  nowStepKeyOf,
  nowStepStatementOf,
  targetPartsOf,
  type NowStepStatement,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/now-step-statement.ts"
import type { WorkActivitySource } from "../../../../../../../../src/browser/components/page/conversation/domain/work-source-pick.ts"
import type { TurnStep } from "../../../../../../../../src/browser/domain/turn-step.ts"
import type { BackgroundTask } from "../../../../../../../../src/shared/session-driver/background-task.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../../fixture/tool-use-id.ts"

const START = 1_700_000_000_000

function runningStep(name: string, input: unknown, startedAt = START): TurnStep {
  return {
    toolUseId: `tu-${name}`,
    name,
    input,
    nested: false,
    startedAt: { kind: "stamped", at: startedAt },
    status: { kind: "running" },
    backgroundEnd: { kind: "foreground" },
    phase: { kind: "none" },
  }
}

function sourceOf(overrides: Partial<WorkActivitySource> = {}, steps: readonly TurnStep[] = []) {
  return {
    turnStepList: {
      kind: "turn",
      steps,
      plan: { kind: "none" },
      trail: EMPTY_WORK_PLAN_TRAIL,
      lanes: [],
      carriedLanes: [],
    },
    reportDrafting: { kind: "idle" },
    backgroundTasks: [],
    workflowSteps: [],
    workflowProgress: [],
    turn: { kind: "running", startedAt: START },
    apiTrouble: { kind: "none" },
    records: [],
    phaseNames: {},
    now: START + 5_000,
    ...overrides,
  } satisfies WorkActivitySource
}

function doing(statement: NowStepStatement) {
  if (statement.kind !== "doing") {
    throw new Error("doing を期待した")
  }
  return statement
}

describe("nowStepStatementOf", () => {
  it.each([
    ["Read", { file_path: "/a/b.ts" }, "/a/b.ts"],
    ["Grep", { pattern: "架空" }, "架空"],
    ["Glob", { pattern: "*.ts" }, "*.ts"],
    ["Edit", { file_path: "/a.ts" }, "/a.ts"],
    ["MultiEdit", { file_path: "/a.ts" }, "/a.ts"],
    ["NotebookEdit", { file_path: "/a.ipynb" }, "/a.ipynb"],
    ["Write", { file_path: "/a.ts" }, "/a.ts"],
    ["Bash", { command: "pnpm run test" }, "pnpm run test"],
    ["WebFetch", { url: "https://example.test" }, "https://example.test"],
    ["WebSearch", { query: "架空" }, "架空"],
  ])("走っている %s は対象と経過だけを言い、つなぎと動詞を付けない", (name, input, target) => {
    const statement = doing(nowStepStatementOf(sourceOf({}, [runningStep(name, input)])))
    expect(statement).toMatchObject({
      target,
      particle: "",
      verb: "",
      mono: true,
      elapsed: "5秒",
      aside: "",
    })
  })

  it.each([
    ["Edit", { file_path: "/a.ts" }, "write"],
    ["MultiEdit", { file_path: "/a.ts" }, "write"],
    ["NotebookEdit", { file_path: "/a.ipynb" }, "write"],
    ["Write", { file_path: "/a.ts" }, "write"],
    ["Read", { file_path: "/a/b.ts" }, "read"],
    ["Grep", { pattern: "架空" }, "read"],
    ["Glob", { pattern: "*.ts" }, "read"],
    ["Bash", { command: "pnpm run test" }, "run"],
  ])("走っている %s の対象には種類 %s の印を付ける", (name, input, toolKind) => {
    const statement = doing(nowStepStatementOf(sourceOf({}, [runningStep(name, input)])))
    expect(statement).toMatchObject({ toolKind })
  })

  it.each([
    ["表に無い道具", "WebFetch", { url: "https://example.test" }],
    ["MCP の道具", "mcp__架空__道具", { a: "b" }],
    ["対象が引けず動詞で言う文", "Read", {}],
  ])("%s には種類の印を付けない", (_label, name, input) => {
    const statement = doing(nowStepStatementOf(sourceOf({}, [runningStep(name, input)])))
    expect(statement).not.toHaveProperty("toolKind")
  })

  it("走っているメインの手順の対象のファイルパスは、会話の作業ディレクトリからの相対パスで言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({ cwd: "/架空/作業" }, [
          runningStep("Read", { file_path: "/架空/作業/src/a.ts" }),
        ]),
      ),
    )
    expect(statement).toMatchObject({ toolKind: "read", target: "src/a.ts" })
  })

  it("対象が引けない道具の手順は動詞だけで言う", () => {
    const statement = doing(nowStepStatementOf(sourceOf({}, [runningStep("Read", {})])))
    expect(statement).toMatchObject({ target: "", particle: "", verb: "読んでいます" })
  })

  it("表に無い道具・MCP の道具は道具の名前だけを等幅で言う", () => {
    const statement = doing(
      nowStepStatementOf(sourceOf({}, [runningStep("mcp__架空__道具", { a: "b" })])),
    )
    expect(statement).toMatchObject({
      target: "mcp__架空__道具",
      particle: "",
      verb: "",
      mono: true,
    })
  })

  it("走っている Agent は役（綴りのまま）に任せ、説明を添え書きにする。役が無ければ「委譲先」", () => {
    const both = doing(
      nowStepStatementOf(
        sourceOf({}, [
          runningStep("Agent", { subagent_type: "架空の役", description: "架空の説明" }),
        ]),
      ),
    )
    expect(both).toMatchObject({
      target: "架空の役",
      particle: "に",
      verb: "任せています",
      mono: false,
      aside: "架空の説明",
      elapsed: "5秒",
    })
    const only = doing(
      nowStepStatementOf(sourceOf({}, [runningStep("Task", { description: "架空の説明" })])),
    )
    expect(only).toMatchObject({ target: "委譲先", verb: "任せています", aside: "架空の説明" })
  })

  const WORKFLOW = {
    taskId: checkedTaskId("wf-1"),
    kind: "workflow",
    description: "架空の流れ",
  } satisfies BackgroundTask

  it("バックグラウンドのワークフロースクリプトの agent が手順の合間に走っていればフェーズの題を対象にする（agentId の無い門で待つエージェントは見ない）", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          backgroundTasks: [WORKFLOW],
          phaseNames: { 架空のフェーズ: "架空のフェーズの名前" },
          workflowSteps: [
            {
              taskId: WORKFLOW.taskId,
              agentId: "agent-1",
              toolUseId: checkedToolUseId("tu-1"),
              name: "Read",
              input: {},
              cwd: "/架空/作業",
              startedAt: START,
              running: false,
            },
          ],
          workflowProgress: [
            {
              taskId: WORKFLOW.taskId,
              phases: [],
              agents: [
                { index: 0, agentId: "agent-1", state: "progress", phaseTitle: "架空のフェーズ" },
                { index: 1, state: "start", phaseTitle: "架空の門で待つフェーズ" },
              ],
            },
          ],
        }),
      ),
    )
    expect(statement).toMatchObject({
      target: "架空のフェーズの名前",
      particle: "を",
      verb: "進めています",
    })
  })

  it("agent のフェーズの id がワークプランの名前に引けなければ、id を出さずワークフロースクリプトの説明を言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          backgroundTasks: [WORKFLOW],
          phaseNames: {},
          workflowSteps: [
            {
              taskId: WORKFLOW.taskId,
              agentId: "agent-1",
              toolUseId: checkedToolUseId("tu-1"),
              name: "Read",
              input: {},
              cwd: "/架空/作業",
              startedAt: START,
              running: false,
            },
          ],
          workflowProgress: [
            {
              taskId: WORKFLOW.taskId,
              phases: [],
              agents: [{ index: 0, agentId: "agent-1", state: "progress", phaseTitle: "impl-2" }],
            },
          ],
        }),
      ),
    )
    expect(statement.target).not.toContain("impl-2")
    expect(statement.target).toContain("架空の流れ")
  })

  it("バックグラウンドの手順が走っていれば、その対象と経過を言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          backgroundTasks: [WORKFLOW],
          workflowSteps: [
            {
              taskId: WORKFLOW.taskId,
              agentId: "agent-1",
              toolUseId: checkedToolUseId("tu-1"),
              name: "Bash",
              input: { command: "架空" },
              cwd: "/架空/作業",
              startedAt: START,
              running: true,
            },
          ],
        }),
      ),
    )
    expect(statement).toMatchObject({
      target: "架空",
      particle: "",
      verb: "",
      elapsed: "5秒",
    })
  })

  it("バックグラウンドの手順の対象のファイルパスは、その手順の作業ディレクトリからの相対パスで言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          backgroundTasks: [WORKFLOW],
          workflowSteps: [
            {
              taskId: WORKFLOW.taskId,
              agentId: "agent-1",
              toolUseId: checkedToolUseId("tu-1"),
              name: "Edit",
              input: { file_path: "/架空/レーン/src/a.ts" },
              cwd: "/架空/レーン",
              startedAt: START,
              running: true,
            },
          ],
        }),
      ),
    )
    expect(statement).toMatchObject({ toolKind: "write", target: "src/a.ts" })
  })

  it("手順を持たないバックグラウンドタスクは説明を対象にする", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          backgroundTasks: [
            { taskId: checkedTaskId("bash-1"), kind: "shell", description: "架空の待ち" },
          ],
        }),
      ),
    )
    expect(statement).toMatchObject({
      target: "架空の待ち",
      particle: "",
      verb: "",
      mono: false,
    })
  })

  it("バックグラウンドで委譲先が動いていれば「<役> に任せています」と言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf(
          {
            backgroundTasks: [
              { taskId: checkedTaskId("agent-1"), kind: "agent", description: "架空の説明" },
            ],
          },
          [
            {
              ...runningStep("Agent", { subagent_type: "架空の役", description: "架空の説明" }),
              status: { kind: "done", finishedAt: { kind: "stamped", at: START } },
            },
            {
              ...runningStep("Read", { file_path: "/a.ts" }),
              nested: true,
              status: { kind: "done", finishedAt: { kind: "stamped", at: START } },
            },
          ],
        ),
      ),
    )
    expect(statement).toMatchObject({
      target: "架空の役",
      particle: "に",
      verb: "任せています",
      aside: "架空の説明",
    })
  })

  it("report を書いている途中は「レポートを書いています」", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          reportDrafting: { kind: "drafting", toolUseId: "tu-r", components: [], held: [] },
        }),
      ),
    )
    expect(statement).toMatchObject({
      verb: "レポートを書いています",
      target: "",
      particle: "",
      elapsed: "",
    })
  })

  it("何も走っていなければ「考えています」、依頼が会話の片付けなら「会話を片付けています」", () => {
    expect(doing(nowStepStatementOf(sourceOf()))).toMatchObject({
      verb: "考えています",
      target: "",
      particle: "",
    })
    const records: WorkActivitySource["records"] = [
      {
        kind: "request",
        turnId: 1,
        text: "/clear",
        images: [],
        documents: [],
        time: { kind: "stamped", at: START },
      },
    ]
    expect(doing(nowStepStatementOf(sourceOf({ records })))).toMatchObject({
      verb: "会話を片付けています",
    })
  })

  it("API の再試行中は「API の応答 を待っています」に回数を添え書きにし、詳細を title 用に持つ", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({
          apiTrouble: {
            kind: "retrying",
            at: START,
            attempt: 2,
            maxRetries: 10,
            retryDelayMs: 4_000,
            error: "overloaded",
          },
        }),
      ),
    )
    expect(statement).toMatchObject({
      target: "API の応答",
      particle: "を",
      verb: "待っています",
      aside: "2回目の再試行",
    })
    expect(statement.retryDetail).toContain("4秒")
  })

  it("答え待ちは行を出さない", () => {
    expect(
      nowStepStatementOf(
        sourceOf({
          firstPending: {
            kind: "permission",
            id: "ask-1",
            toolName: "Bash",
            input: {},
            askedAt: START,
          },
        }),
      ),
    ).toEqual({ kind: "asking" })
  })

  it("手順が 121 秒続いても添え書きを付けず、秒だけが伸びる", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({ now: START + 121_000 }, [runningStep("Bash", { command: "x" })]),
      ),
    )
    expect(statement).toMatchObject({ aside: "", elapsed: "2分01秒" })
  })
})

describe("targetPartsOf", () => {
  it.each([
    ["pnpm run test sort-order", true, "pnpm run test", "sort-order"],
    ["src/a/sort-order.ts", true, "src/a/", "sort-order.ts"],
    ["sort-order", true, "sort-order", ""],
    ["架空の API の応答", false, "架空の API の応答", ""],
    ["a/b c", false, "a/b c", ""],
  ])("%s（等幅 %s）は頭と最後の語に分ける", (target, mono, head, tail) => {
    expect(targetPartsOf(target, mono)).toEqual({ head, tail })
  })
})

describe("nowStepKeyOf", () => {
  const read = doing(
    nowStepStatementOf(sourceOf({}, [runningStep("Read", { file_path: "/a/b.ts" })])),
  )

  it("秒だけ違う2つは同じ鍵", () => {
    const later = doing(
      nowStepStatementOf(
        sourceOf({ now: START + 60_000 }, [runningStep("Read", { file_path: "/a/b.ts" })]),
      ),
    )
    expect(nowStepKeyOf(later)).toBe(nowStepKeyOf(read))
  })

  it("対象か道具が違えば別の鍵", () => {
    const otherTarget = doing(
      nowStepStatementOf(sourceOf({}, [runningStep("Read", { file_path: "/a/c.ts" })])),
    )
    const otherTool = doing(
      nowStepStatementOf(sourceOf({}, [runningStep("Write", { file_path: "/a/b.ts" })])),
    )
    expect(nowStepKeyOf(otherTarget)).not.toBe(nowStepKeyOf(read))
    expect(nowStepKeyOf(otherTool)).not.toBe(nowStepKeyOf(read))
  })
})

describe("nowStepStatementOf のエージェントの並走", () => {
  const progressOf = (states: readonly ("progress" | "done")[]) => [
    {
      taskId: checkedTaskId("wf-par"),
      phases: [],
      agents: states.map((state, index) => ({
        index,
        agentId: `agent-${String(index)}`,
        state,
        startedAt: START,
        phaseTitle: "架空のフェーズ",
      })),
    },
  ]

  it("走っているエージェントが2つ以上なら、件数を言う", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({ workflowProgress: progressOf(["progress", "progress", "done"]) }, [
          runningStep("Read", { file_path: "/a.ts" }),
        ]),
      ),
    )

    expect(statement).toMatchObject({
      target: "エージェント 2 件",
      particle: "が",
      verb: "並んで動いています",
    })
  })

  it("走っているエージェントが1つなら、今の文のまま", () => {
    const statement = doing(
      nowStepStatementOf(
        sourceOf({ workflowProgress: progressOf(["progress", "done"]) }, [
          runningStep("Read", { file_path: "/a.ts" }),
        ]),
      ),
    )

    expect(statement).toMatchObject({ tool: "Read", target: "/a.ts" })
  })
})
