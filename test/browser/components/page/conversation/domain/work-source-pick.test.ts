import { describe, expect, it } from "vitest"

import {
  type PickedWorkSource,
  pickWorkSource,
  type WorkActivitySource,
} from "../../../../../../src/browser/components/page/conversation/domain/work-source-pick.ts"
import type { TurnStep } from "../../../../../../src/browser/domain/turn-step.ts"
import type { BackgroundTask } from "../../../../../../src/shared/session-driver/background-task.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../src/shared/session/work-plan-trail.ts"
import type { WorkflowStep } from "../../../../../../src/shared/session/workflow-step.ts"
import { checkedTaskId } from "../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../fixture/tool-use-id.ts"

const START = 1_700_000_000_000

function sourceOf(overrides: Partial<WorkActivitySource>, steps: readonly TurnStep[] = []) {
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

const RUNNING_READ = {
  toolUseId: "tu-read",
  name: "Read",
  input: { file_path: "/a.ts" },
  nested: false,
  startedAt: { kind: "stamped", at: START },
  status: { kind: "running" },
  backgroundEnd: { kind: "foreground" },
  phase: { kind: "none" },
} satisfies TurnStep

const PENDING = {
  firstPending: {
    kind: "permission",
    id: "ask-1",
    toolName: "Bash",
    input: {},
    askedAt: START,
  },
} satisfies Partial<WorkActivitySource>

const RETRYING = {
  apiTrouble: {
    kind: "retrying",
    at: START,
    attempt: 2,
    maxRetries: 10,
    retryDelayMs: 4_000,
    error: "overloaded",
  },
} satisfies Partial<WorkActivitySource>

const DRAFTING = {
  reportDrafting: { kind: "drafting", toolUseId: "tu-r", components: [], held: [] },
} satisfies Partial<WorkActivitySource>

const PARALLEL = {
  workflowProgress: [
    {
      taskId: checkedTaskId("wf-par"),
      phases: [],
      agents: [0, 1].map((index) => ({
        index,
        agentId: `agent-${String(index)}`,
        state: "progress",
        startedAt: START,
        phaseTitle: "架空のフェーズ",
      })),
    },
  ],
} satisfies Partial<WorkActivitySource>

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

const WORKFLOW_STEP = {
  taskId: WORKFLOW.taskId,
  agentId: "agent-1",
  toolUseId: checkedToolUseId("tu-1"),
  name: "Bash",
  input: { command: "架空" },
  cwd: "/架空/作業",
  startedAt: START,
  running: true,
} satisfies WorkflowStep

describe("pickWorkSource", () => {
  it.each<{
    readonly name: string
    readonly overrides: Partial<WorkActivitySource>
    readonly steps?: readonly TurnStep[]
    readonly picked: {
      readonly kind: PickedWorkSource["kind"]
      readonly beneath?: { readonly kind: PickedWorkSource["kind"] }
    }
  }>([
    {
      name: "答え待ちは再試行より強い",
      overrides: { ...PENDING, ...RETRYING },
      picked: { kind: "asking" },
    },
    {
      name: "再試行は下書きより強く、下書きを下に持つ",
      overrides: { ...RETRYING, ...DRAFTING },
      picked: { kind: "retrying", beneath: { kind: "drafting" } },
    },
    {
      name: "下書きは並走より強い",
      overrides: { ...DRAFTING, ...PARALLEL },
      picked: { kind: "drafting" },
    },
    {
      name: "並走は走っている手順より強く、走っている手順を下に持つ",
      overrides: PARALLEL,
      steps: [RUNNING_READ],
      picked: { kind: "parallel", beneath: { kind: "running" } },
    },
    {
      name: "走っている手順はバックグラウンドの手順より強い",
      overrides: { backgroundTasks: [WORKFLOW], workflowSteps: [WORKFLOW_STEP] },
      steps: [RUNNING_READ],
      picked: { kind: "running" },
    },
    {
      name: "バックグラウンドの手順はバックグラウンドの説明より強い",
      overrides: { backgroundTasks: [SHELL, WORKFLOW], workflowSteps: [WORKFLOW_STEP] },
      picked: { kind: "background-step" },
    },
    {
      name: "バックグラウンドの説明は考えているより強い",
      overrides: { backgroundTasks: [SHELL] },
      picked: { kind: "background-summary" },
    },
  ])("$name", ({ overrides, steps, picked }) => {
    expect(pickWorkSource(sourceOf(overrides, steps))).toMatchObject(picked)
  })
})
