import { cleanup } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { WorkStripSteps } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/work-strip-step-list.ts"
import { useMainViewContent } from "../../../../../../../../src/browser/components/page/conversation/stores/main-view-content.ts"
import { useWorkStripSteps } from "../../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import type { BackgroundTask } from "../../../../../../../../src/shared/session-driver/background-task.ts"
import type { SessionEvent } from "../../../../../../../../src/shared/session/session-event.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../../fixture/tool-use-id.ts"
import {
  activityTextAt,
  foldTimed,
  plan,
  START,
  stripAt,
  workRequest,
} from "../../../../../../../fixture/work-strip.ts"
import { putSession } from "../../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const WORKFLOW = {
  taskId: checkedTaskId("wf-1"),
  kind: "workflow",
  description: "架空の流れ",
} satisfies BackgroundTask
const SHELL = {
  taskId: checkedTaskId("bash-1"),
  kind: "shell",
  description: "架空の待ち",
} satisfies BackgroundTask

const tasksChanged = (...tasks: readonly BackgroundTask[]): SessionEvent => ({
  kind: "background-tasks-changed",
  tasks,
})
const progressOf = (taskId: string, ...agentIds: readonly string[]): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: checkedTaskId(taskId),
    phases: [],
    agents: agentIds.map((agentId, index) => ({
      index,
      agentId,
      state: "progress",
      phaseTitle: "架空のフェーズ",
    })),
  },
})
const WORKFLOW_PROGRESS = progressOf("wf-1", "agent-1")
const stepStarted = (
  name: string,
  input: Readonly<Record<string, string>>,
  agentId = "agent-1",
): SessionEvent => ({
  kind: "workflow-step-started",
  agentId,
  toolUseId: checkedToolUseId(`tu-${name}`),
  name,
  input,
  cwd: "/架空/作業",
})
const stepFinished = (name: string, agentId = "agent-1"): SessionEvent => ({
  kind: "workflow-step-finished",
  agentId,
  toolUseId: checkedToolUseId(`tu-${name}`),
  failed: false,
})
const completed: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
const nestedRead: readonly SessionEvent[] = [
  {
    kind: "tool-started",
    toolUseId: checkedToolUseId("nested-1"),
    name: "Read",
    input: { file_path: "/架空/a.ts" },
    parentToolUseId: checkedToolUseId("parent-1"),
  },
  {
    kind: "tool-finished",
    toolUseId: checkedToolUseId("nested-1"),
    content: "架空の結果",
    isError: false,
  },
]

function activityAfter(...events: readonly SessionEvent[]): string | undefined {
  return activityTextAt(
    foldTimed(
      [workRequest, plan, ...events].map((event, index) => [event, START + index * 1_000] as const),
    ),
    START + 60_000,
  )
}

describe("useWorkStrip（ワークフロースクリプトの中の手順）", () => {
  it("手順が届くまでは説明、届いたらいちばん新しく始まった手順の要約に書き換わる", () => {
    expect(activityAfter(tasksChanged(WORKFLOW), WORKFLOW_PROGRESS, completed)).toBe(
      "バックグラウンドで 架空の流れ",
    )
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        WORKFLOW_PROGRESS,
        completed,
        stepStarted("Bash", { command: "架空のコマンド" }),
      ),
    ).toBe("バックグラウンドで · Bash  架空のコマンド · 55秒")
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        WORKFLOW_PROGRESS,
        completed,
        stepStarted("Bash", { command: "架空のコマンド" }),
        stepStarted("Read", { file_path: "/架空/a.ts" }),
      ),
    ).toBe("バックグラウンドで · Read  /架空/a.ts · 54秒")
  })

  it("手順が終わって agent が走っていれば「バックグラウンドで · 考えている」、agent が全部 done ならワークフロースクリプトの説明に戻る", () => {
    const base = [
      tasksChanged(WORKFLOW),
      WORKFLOW_PROGRESS,
      stepStarted("Bash", { command: "架空のコマンド" }),
    ]
    expect(activityAfter(...base, stepFinished("Bash"))).toBe("バックグラウンドで · 考えている")
    expect(
      activityAfter(
        ...base,
        stepFinished("Bash"),
        stepStarted("Read", { file_path: "/架空/a.ts" }),
      ),
    ).toBe("バックグラウンドで · Read  /架空/a.ts · 54秒")
    expect(
      activityAfter(...base, stepFinished("Bash"), {
        kind: "workflow-progress",
        progress: {
          taskId: checkedTaskId("wf-1"),
          phases: [],
          agents: [{ index: 0, agentId: "agent-1", state: "done", phaseTitle: "" }],
        },
      }),
    ).toBe("バックグラウンドで 架空の流れ")
  })

  it("ワークフロースクリプトが顔ぶれから外れると手順は消え、同じ id で始め直しても前の手順は出ない", () => {
    const events = [
      tasksChanged(WORKFLOW),
      WORKFLOW_PROGRESS,
      stepStarted("Bash", { command: "架空のコマンド" }),
      tasksChanged(),
    ]
    expect(activityAfter(...events)).toBe("考えている")
    expect(activityAfter(...events, tasksChanged(WORKFLOW))).toBe("バックグラウンドで 架空の流れ")
  })

  it("session-ended のあとは手順を持ち越さない", () => {
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        WORKFLOW_PROGRESS,
        stepStarted("Bash", { command: "架空のコマンド" }),
        { kind: "session-ended", reason: "セッションが終了した" },
        workRequest,
        plan,
        tasksChanged(WORKFLOW),
      ),
    ).toBe("バックグラウンドで 架空の流れ")
  })

  it("ワークフロースクリプトの手順が届いたあとにバックグラウンドの Bash が立っても、2行目はその手順のまま", () => {
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        WORKFLOW_PROGRESS,
        stepStarted("Bash", { command: "架空のコマンド" }),
        tasksChanged(WORKFLOW, SHELL),
      ),
    ).toBe("バックグラウンドで · Bash  架空のコマンド · 56秒")
  })

  it("手順を持つワークフロースクリプトとサブエージェントがいれば、新しく始まった方を出す", () => {
    const agentTask = {
      taskId: checkedTaskId("agent-task-1"),
      kind: "agent",
      description: "架空の委譲",
    } satisfies BackgroundTask
    const bash = stepStarted("Bash", { command: "架空のコマンド" })
    const head = [tasksChanged(WORKFLOW, agentTask), WORKFLOW_PROGRESS]
    expect(activityAfter(...head, ...nestedRead, bash)).toBe(
      "バックグラウンドで · Bash  架空のコマンド · 54秒",
    )
    expect(activityAfter(...head, bash, ...nestedRead)).toBe("バックグラウンドで · 考えている")
  })

  it("手順を持つワークフロースクリプトが2本あれば、新しく始まった方を出す", () => {
    const second = {
      taskId: checkedTaskId("wf-2"),
      kind: "workflow",
      description: "架空の別の流れ",
    } satisfies BackgroundTask
    expect(
      activityAfter(
        tasksChanged(WORKFLOW, second),
        WORKFLOW_PROGRESS,
        progressOf("wf-2", "agent-2"),
        stepStarted("Bash", { command: "架空のコマンド" }),
        stepStarted("Read", { file_path: "/架空/a.ts" }, "agent-2"),
        stepStarted("Glob", { pattern: "架空" }),
      ),
    ).toBe("バックグラウンドで · Glob  架空 · 53秒")
  })

  it("ワークフロースクリプトが動いていないときに届いた手順は捨てる", () => {
    expect(
      activityAfter(stepStarted("Bash", { command: "架空のコマンド" }), tasksChanged(WORKFLOW)),
    ).toBe("バックグラウンドで 架空の流れ")
  })

  it("ワークフロースクリプトの agent でない agent_id の手順では文が替わらない", () => {
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        WORKFLOW_PROGRESS,
        stepStarted("Bash", { command: "架空のコマンド" }),
        stepStarted("Read", { file_path: "/架空/a.ts" }, "subagent-1"),
        completed,
      ),
    ).toBe("バックグラウンドで · Bash  架空のコマンド · 56秒")
  })

  it("バックグラウンドのサブエージェントの手順が済んでいれば「バックグラウンドで · 考えている」にする", () => {
    expect(
      activityAfter(
        {
          kind: "background-tasks-changed",
          tasks: [
            { taskId: checkedTaskId("agent-task-1"), kind: "agent", description: "架空の委譲" },
          ],
        },
        ...nestedRead,
        completed,
      ),
    ).toBe("バックグラウンドで · 考えている")
  })

  it("ワークフロースクリプトの写しが届く前の手順は捨てる", () => {
    expect(
      activityAfter(
        tasksChanged(WORKFLOW),
        stepStarted("Bash", { command: "架空のコマンド" }),
        WORKFLOW_PROGRESS,
        completed,
      ),
    ).toBe("バックグラウンドで 架空の流れ")
  })
})

describe("useWorkStrip（ワークフローの1段の図とメインの段）", () => {
  const mainTool = (id: string, name: string): readonly SessionEvent[] => [
    {
      kind: "tool-started",
      toolUseId: checkedToolUseId(id),
      name,
      input: {},
      parentToolUseId: undefined,
    },
    { kind: "tool-finished", toolUseId: checkedToolUseId(id), content: "", isError: false },
  ]
  const planAt = (current: number): SessionEvent => ({
    ...plan,
    phases: ["架空の着手", "架空の実装", "架空の送り出し"],
    phaseIds: ["claim", "impl", "ship"],
    delegatedRange: current === 0 ? { kind: "none" } : { kind: "range", first: 1, count: 1 },
    current,
  })
  const implProgress: SessionEvent = {
    kind: "workflow-progress",
    progress: {
      taskId: WORKFLOW.taskId,
      phases: [],
      agents: [{ index: 0, agentId: "agent-1", state: "progress", phaseTitle: "impl" }],
    },
  }
  const state = foldTimed(
    [
      workRequest,
      ...mainTool("pre-1", "Bash"),
      planAt(0),
      ...mainTool("claim-1", "Bash"),
      planAt(1),
      ...mainTool("wf-call", "Workflow"),
      tasksChanged(WORKFLOW),
      implProgress,
    ].map((event, index) => [event, START + index * 1_000] as const),
  )
  const exchangeNow = (): number => {
    putSession(state)
    const { content } = useMainViewContent.getState()
    return content.kind === "welcome" ? -1 : content.exchange
  }
  const openedSteps = (): WorkStripSteps => {
    const strip = stripAt(state, START + 60_000)
    if (strip.kind === "none") throw new Error("帯が出ていない")
    return strip.steps
  }
  const firstRunView = (steps: WorkStripSteps) =>
    steps.diagrams.kind === "runs" ? steps.diagrams.workflows[0]?.view : undefined

  afterEach(() => {
    useWorkStripSteps.setState(useWorkStripSteps.getInitialState(), true)
  })

  it("段はワークプランの全部で、フェーズの行は出さず、ワークプランの前の手順はどの行にも付かない群に残る", () => {
    useWorkStripSteps.getState().toggle(exchangeNow())

    const steps = openedSteps()
    const view = firstRunView(steps)

    expect(steps.card).toEqual([])
    expect(steps.rest.flatMap((group) => group.steps).map((step) => step.key)).toEqual(["pre-1"])
    expect(view?.kind === "open" && view.diagram.stages.map((stage) => stage.name)).toEqual([
      "架空の着手",
      "架空の実装",
      "架空の送り出し",
    ])
    expect(view?.kind === "open" && view.position).toBe("2/3")
  })

  it("着手の段の「メイン」を選ぶと、手元にその段のメインの手順を出す", () => {
    useWorkStripSteps.getState().toggle(exchangeNow())
    useWorkStripSteps.getState().selectWorkflowMain(exchangeNow(), WORKFLOW.taskId, 0)

    expect(firstRunView(openedSteps())).toMatchObject({
      hand: {
        owner: { kind: "main", first: 0 },
        name: "架空の着手",
        steps: [{ key: "claim-1" }],
      },
    })
  })
})
