// レーンの無い依頼の「手順」の詳細に並べる、ワークフロースクリプトの図。どれもメインのワークプランの1段の図で描く。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { DelegatedRange } from "../../../../../../../shared/session/work-plan.ts"
import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../../../../../shared/utils/elapsed-time.ts"
import type { TurnStep } from "../../../../../../domain/turn-step.ts"
import { workflowRunElapsedOf } from "../../../../../../domain/workflow-run-elapsed.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import {
  MAIN_DIAGRAM_SCOPE,
  type SelectedWorkflowAgent,
  unfoldedColumnsOf,
  type UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import { type OneRowDiagram, oneRowDiagramOf } from "./one-row-diagram.ts"
import { type WorkflowAgentHand, workflowHandOf } from "./workflow-agent-hand.ts"

/**
 * ワークフロースクリプト1本の図。`open` は1段の図と、見出しの右端の位置「今/全体」（今の段が無ければ空）と、
 * 手元に出すエージェントか「メイン」（エージェントがいなければ無い）。`folded` は畳んだ見出し1行のエージェントの数と所要。
 */
export type WorkStripWorkflow = {
  readonly taskId: TaskId
  readonly name: string
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: OneRowDiagram
        readonly position: string
        readonly hand?: WorkflowAgentHand
      }
    | { readonly kind: "folded"; readonly agentCount: number; readonly duration: string }
}

const WORKFLOW_FALLBACK_NAME = "ワークフロースクリプト"

/**
 * 図に並べるワークフロースクリプト（新しい順）。開いて描くのは、いちばん新しいものと利用者が開いたもの。
 * `segments`・`recaps`・`steps`・`phaseIds`・`delegatedRange` はメインのワークプランと依頼の手順のもので、`cwd` はメインの手順の対象のパスの基準。
 */
export function drawnWorkflowsOf(
  input: {
    readonly cwd?: string
    readonly steps: readonly TurnStep[]
    readonly segments: readonly WorkStripSegment[]
    readonly recaps: ReadonlyMap<string, PhaseRecap>
    readonly finished: boolean
    readonly backgroundTasks: readonly BackgroundTask[]
    readonly workflowRuns: readonly WorkflowRun[]
    readonly phaseIds: readonly string[]
    readonly delegatedRange: DelegatedRange
    readonly models: readonly ModelEffortSupport[]
    readonly now: number
  },
  list: {
    readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
    readonly openedWorkflowRuns: readonly TaskId[]
    readonly selectedWorkflowAgent: SelectedWorkflowAgent
  },
): readonly WorkStripWorkflow[] {
  const newest = input.workflowRuns.at(-1)
  return input.workflowRuns
    .map((run): WorkStripWorkflow => {
      const name =
        input.backgroundTasks.find((task) => task.taskId === run.taskId)?.description ??
        WORKFLOW_FALLBACK_NAME
      if (run !== newest && !list.openedWorkflowRuns.includes(run.taskId)) {
        const elapsed = workflowRunElapsedOf(run, input.now)
        return {
          taskId: run.taskId,
          name,
          view: {
            kind: "folded",
            agentCount: run.agents.length,
            duration: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
          },
        }
      }
      const diagram = oneRowDiagramOf({
        run,
        segments: input.segments,
        recaps: input.recaps,
        phaseIds: input.phaseIds,
        finished: input.finished,
        main: { range: input.delegatedRange, steps: input.steps },
        unfolded: unfoldedColumnsOf(list.unfoldedWorkflowColumns, MAIN_DIAGRAM_SCOPE),
        models: input.models,
      })
      return {
        taskId: run.taskId,
        name,
        view: {
          kind: "open",
          diagram,
          position: positionOf(input.segments),
          ...workflowHandOf(run, list.selectedWorkflowAgent, input.now, {
            diagram,
            models: input.models,
            ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
          }),
        },
      }
    })
    .toReversed()
}

function positionOf(segments: readonly WorkStripSegment[]): string {
  const planned = segments.filter((segment) => segment.phases.length > 0)
  const at = planned.findIndex(
    (segment) => segment.state === "current" || segment.state === "asking",
  )
  return at < 0 ? "" : `${String(at + 1)}/${String(planned.length)}`
}
