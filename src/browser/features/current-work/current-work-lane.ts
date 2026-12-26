// 一覧のレーン1本（見出しとワークプランのフェーズの並び）を組む。

import type { LaneTaskId } from "../../../shared/session/lane.ts"
import { phaseDurationOf } from "../../../shared/session/phase-duration.ts"
import { plannedPhasesOf } from "../../../shared/session/work-plan.ts"
import type { WorkStripMark } from "../../../shared/session/work-strip-mark.ts"
import type { WorkflowRun } from "../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../shared/utils/elapsed-time.ts"
import { handNameOf, type LanePhaseState, lanePhaseStateOf } from "../../domain/lane-phase.ts"
import {
  LANE_STATUS_LOOK,
  laneCountedUntilOf,
  laneMeasuredOf,
  type LaneView,
} from "../../domain/lane-view.ts"
import { phaseDurationTextOf } from "../../domain/phase-duration-text.ts"
import { workflowRunElapsedOf } from "../../domain/workflow-run-elapsed.ts"

/** レーンのフェーズ1つ。`duration` は済んだフェーズの所要と今のフェーズの経過、`role` は今のフェーズで走るエージェントの名札（ほかは空）。 */
export type CurrentWorkLanePhase = {
  readonly key: string
  readonly name: string
  readonly state: LanePhaseState
  readonly skipped: boolean
  readonly duration: string
  readonly role: string
}

/** 一覧のレーン1本。見出し（状態の印・タスク ID・題・経過）と、そのレーンのワークプランのフェーズの並び。 */
export type CurrentWorkLane = {
  readonly key: string
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly statusLabel: string
  readonly elapsed: string
  /** 前の依頼から持ち越したレーンの起点の依頼（今の依頼のレーンには無い）。`title` は起点の依頼の文（引けなければ空）。 */
  readonly origin?: { readonly turnId: number; readonly title: string }
  readonly phases: readonly CurrentWorkLanePhase[]
}

/**
 * レーンを開始の順に並べる。所要は {@link laneCountedUntilOf} で閉じ、レーンの経過はその実行のエージェントから求める。
 * 済んだ（マージした）レーンは、全部のフェーズを済みにする。
 */
export function toLanePlanView(
  views: readonly LaneView[],
  options: {
    readonly workflowRuns: readonly WorkflowRun[]
    readonly countedUntil: number
    readonly originTitleOf: (turnId: number) => string
  },
): readonly CurrentWorkLane[] {
  const { workflowRuns, countedUntil, originTitleOf } = options
  return views.map((view): CurrentWorkLane => {
    const run = workflowRuns.find((candidate) => candidate.taskId === view.lane.run)
    const elapsed =
      run === undefined ? { kind: "unknown" as const } : workflowRunElapsedOf(run, countedUntil)
    const durationOf = phaseDurationOf(view.trail, {
      kind: "stamped",
      at: run === undefined ? countedUntil : laneCountedUntilOf(view, run, countedUntil),
    })
    const look = LANE_STATUS_LOOK[view.status]
    return {
      key: view.lane.taskId,
      taskId: view.lane.taskId,
      title: view.title,
      mark: look.mark,
      statusLabel: look.label,
      elapsed: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
      ...(view.origin === undefined
        ? {}
        : { origin: { turnId: view.origin.turnId, title: originTitleOf(view.origin.turnId) } }),
      phases: plannedPhasesOf(view.plan).map((phase) => {
        const state = lanePhaseStateOf(view.status, phase.state)
        return {
          key: phase.key,
          name: phase.name,
          state,
          skipped: phase.skipped,
          duration: phaseDurationTextOf({
            ...phase,
            state: state === "stopped" ? "done" : state,
            duration: laneMeasuredOf(view, durationOf(phase.key)),
          }),
          role: state === "current" && run !== undefined ? handNameOf(run) : "",
        }
      }),
    }
  })
}
