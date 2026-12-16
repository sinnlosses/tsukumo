// レーンの1行の値。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { currentPhaseOf } from "../../../../../../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../../../../../shared/utils/elapsed-time.ts"
import type { LaneView } from "../../../../../../domain/lane-view.ts"
import { LANE_STATUS_LOOK } from "../../../../../../domain/lane-view.ts"
import type { WorkStripMark } from "../../../../../../domain/work-strip-mark.ts"
import { workflowRunElapsedOf } from "../../../../../../domain/workflow-run-elapsed.ts"
import { type WorkStripSegment, workSegmentsOf } from "../../../domain/work-segment.ts"
import { laneStopReasonOf } from "./lane-stop-reason.ts"
import { MERGED_HEADING } from "./work-strip-status.ts"
import { workflowHandOf } from "./workflow-agent-hand.ts"

/**
 * レーンの1行。`phaseName` は今のフェーズの名前（止めたレーンは「<名前>で止めた」、済んだレーンは「マージ済み」）、
 * `role` は動いているレーンでは走っているエージェントの名札、止めたレーンでは止めた事情、済んだレーンでは所要（無ければ空）、
 * `position` はワークプランの位置「3/6」（済んだレーンは空）。
 */
export type LaneRowModel = {
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly status: LaneView["status"]
  readonly segments: readonly WorkStripSegment[]
  readonly phaseName: string
  readonly role: string
  readonly position: string
}

export function laneRowOf(
  view: LaneView,
  runs: readonly WorkflowRun[],
  countedUntil: number,
): LaneRowModel {
  const { plan } = view
  const phase = currentPhaseOf(plan)
  const name = phase.kind === "phase" ? phase.name : ""
  const merged = view.status === "merged"
  const { segments, position } = workSegmentsOf(plan, { asking: false, finished: merged })
  return {
    taskId: view.lane.taskId,
    title: view.title,
    mark: LANE_STATUS_LOOK[view.status].mark,
    status: view.status,
    segments,
    phaseName: merged ? MERGED_HEADING : view.status === "stopped" ? `${name}で止めた` : name,
    role: roleOf(view, runs, countedUntil),
    position: position.kind === "shown" ? position.text : "",
  }
}

function roleOf(view: LaneView, runs: readonly WorkflowRun[], countedUntil: number): string {
  const run = runs.find((candidate) => candidate.taskId === view.lane.run)
  switch (view.status) {
    case "stopped":
      return laneStopReasonOf(view, runs)
    case "merged": {
      if (run === undefined) {
        return ""
      }
      const elapsed = workflowRunElapsedOf(run, countedUntil)
      return elapsed.kind === "known" ? formatMeasured(elapsed) : ""
    }
    case "running":
    case "awaiting-merge": {
      if (run === undefined) {
        return ""
      }
      const { hand } = workflowHandOf(run, { kind: "none" }, countedUntil, { models: [] })
      return hand?.state === "running" ? hand.name : ""
    }
  }
}
