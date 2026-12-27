import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { WorkStrip } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import { useWorkStripSteps } from "../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import type { BackgroundTask } from "../../../../../../../src/shared/session-driver/background-task.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import type { WorkflowAgent } from "../../../../../../../src/shared/session/workflow-step.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { plan, stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { putSession } from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  useWorkStripSteps.setState(useWorkStripSteps.getInitialState(), true)
})

const PHASES = ["架空の計画", "架空の実装", "架空のレビュー", "架空の振り返り"]
const WORKFLOW = {
  taskId: checkedTaskId("wf-1"),
  kind: "workflow",
  description: "架空の流れ",
} satisfies BackgroundTask

const workPlan: SessionEvent = { ...plan(2, "", PHASES), phaseIds: PHASES }
const tasksChanged: SessionEvent = { kind: "background-tasks-changed", tasks: [WORKFLOW] }
const reviewer = (index: number): WorkflowAgent => ({
  index,
  agentId: `agent-${String(index)}`,
  label: `架空のレビュー ${String(index)}`,
  phaseTitle: "架空のレビュー",
  state: "progress",
  queuedAt: 2,
  startedAt: 2,
})
const progressOf = (agents: readonly WorkflowAgent[]): SessionEvent => ({
  kind: "workflow-progress",
  progress: { taskId: WORKFLOW.taskId, phases: [], agents },
})

describe("「手順」の口の、失敗したエージェントの印", () => {
  it("失敗したエージェントがいるときだけ、閉じた「手順」の口に赤い点が付く", () => {
    const failed: WorkflowAgent = { ...reviewer(1), state: "error", stopReason: "failed" }
    putSession(stateAfter([requestEvent(), workPlan, tasksChanged, progressOf([failed])]))
    render(<WorkStrip stepsOpener="popover" />)
    expect(screen.getByRole("button", { name: /失敗したエージェントがある/ })).toBeTruthy()
    cleanup()

    putSession(stateAfter([requestEvent(), workPlan, tasksChanged, progressOf([reviewer(1)])]))
    render(<WorkStrip stepsOpener="popover" />)
    expect(screen.queryByRole("button", { name: /失敗したエージェントがある/ })).toBeNull()
  })
})
