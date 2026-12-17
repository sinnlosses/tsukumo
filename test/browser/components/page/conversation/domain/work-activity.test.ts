import { describe, expect, it } from "vitest"

import { workActivityOf } from "../../../../../../src/browser/components/page/conversation/domain/work-activity.ts"
import type { WorkActivitySource } from "../../../../../../src/browser/components/page/conversation/domain/work-source-pick.ts"
import type { ApiTrouble } from "../../../../../../src/shared/session-driver/api-trouble.ts"
import type { TurnStep } from "../../../../../../src/shared/session/turn-step.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../src/shared/session/work-plan-trail.ts"
import { checkedTaskId } from "../../../../../fixture/task-id.ts"

const START = 1_700_000_000_000

const RETRYING = {
  kind: "retrying",
  at: START,
  attempt: 2,
  maxRetries: 10,
  retryDelayMs: 4_000,
  error: "overloaded",
} satisfies ApiTrouble

function parallelWithRunningBash(apiTrouble: ApiTrouble) {
  return {
    turnStepList: {
      kind: "turn",
      steps: [
        {
          toolUseId: "tu-bash",
          name: "Bash",
          input: { command: "架空" },
          nested: false,
          startedAt: { kind: "stamped", at: START },
          status: { kind: "running" },
          backgroundEnd: { kind: "foreground" },
          phase: { kind: "none" },
        },
      ],
      plan: { kind: "none" },
      trail: EMPTY_WORK_PLAN_TRAIL,
      lanes: [],
      carriedLanes: [],
    },
    reportDrafting: { kind: "idle" },
    backgroundTasks: [],
    workflowSteps: [],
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
    turn: { kind: "running", startedAt: START },
    apiTrouble,
    records: [],
    phaseNames: {},
    now: START + 5_000,
  } satisfies WorkActivitySource
}

describe("workActivityOf", () => {
  it.each<{
    readonly name: string
    readonly apiTrouble: ApiTrouble
    readonly retry:
      | { readonly kind: "none" }
      | { readonly kind: "retrying"; readonly label: string }
  }>([
    { name: "並走だけ", apiTrouble: { kind: "none" }, retry: { kind: "none" } },
    {
      name: "並走に再試行が重なる",
      apiTrouble: RETRYING,
      retry: { kind: "retrying", label: "再試行中 2/10" },
    },
  ])(
    "走っているエージェント2件と走っている Bash があれば、並走の文を持たず走っている手順の行を言う（$name）",
    ({ apiTrouble, retry }) => {
      expect(workActivityOf(parallelWithRunningBash(apiTrouble))).toMatchObject({
        kind: "running",
        text: "Bash  架空 · 5秒",
        mono: true,
        retry,
      })
    },
  )

  it("走っているメインの手順の対象のファイルパスは、会話の作業ディレクトリからの相対パスで言う", () => {
    const source = parallelWithRunningBash({ kind: "none" })
    const read = {
      toolUseId: "tu-read",
      name: "Read",
      input: { file_path: "/架空/作業/a.ts" },
      nested: false,
      startedAt: { kind: "stamped", at: START },
      status: { kind: "running" },
      backgroundEnd: { kind: "foreground" },
      phase: { kind: "none" },
    } satisfies TurnStep

    expect(
      workActivityOf({
        ...source,
        cwd: "/架空/作業",
        turnStepList: { ...source.turnStepList, steps: [read] },
      }),
    ).toMatchObject({ kind: "running", text: "Read  a.ts · 5秒" })
  })
})
