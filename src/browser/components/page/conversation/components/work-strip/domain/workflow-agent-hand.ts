// エージェントの手元の手順1行の材料。

import { summarizeToolInput } from "../../../../../../../shared/session-driver/tool-summary.ts"
import type { WorkflowAgentStep } from "../../../../../../../shared/session/workflow-run.ts"
import { formatElapsed } from "../../../../../../../shared/utils/elapsed-time.ts"

/** 畳んだ姿で出す直近の手順の数。 */
export const WORKFLOW_HAND_RECENT = 4

const CLOCK = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})

/** 手元の手順1行。`elapsed` は終わった手順の所要と走っている手順の経過。 */
export type WorkflowHandStep = {
  readonly key: string
  readonly clock: string
  readonly state: "running" | "done" | "failed"
  readonly tool: string
  readonly target: string
  readonly elapsed: string
}

/** 走っている手順の `elapsed` は `now` までの経過。 */
export function handStepOf(step: WorkflowAgentStep, now: number): WorkflowHandStep {
  const finishedAt = step.finishedAt ?? now
  return {
    key: step.toolUseId,
    clock: CLOCK.format(step.startedAt),
    state: step.finishedAt === undefined ? "running" : step.failed ? "failed" : "done",
    tool: step.name,
    target: summarizeToolInput(step.name, step.input, "drop", step.cwd),
    elapsed: formatElapsed(Math.max(0, Math.round((finishedAt - step.startedAt) / 1000))),
  }
}
