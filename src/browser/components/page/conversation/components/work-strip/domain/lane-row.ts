// レーンの1行の値。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import {
  currentPhaseOf,
  type LatestWorkPlan,
} from "../../../../../../../shared/session/work-plan.ts"
import {
  type WorkStripSegment,
  workSegmentsOf,
} from "../../../../../../../shared/session/work-segment.ts"
import type { WorkStripMark } from "../../../../../../../shared/session/work-strip-mark.ts"
import {
  MERGED_HEADING,
  stoppedHeadingOf,
} from "../../../../../../../shared/session/work-strip-status.ts"
import type { LaneView } from "../../../../../../domain/lane-view.ts"
import { LANE_STATUS_LOOK } from "../../../../../../domain/lane-view.ts"
import { MAIN_ROW_ID } from "./lane-section.ts"

/**
 * レーンの1行。`phaseName` は今のフェーズの名前（止めたレーンは「<名前>で止めた」、済んだレーンは「マージ済み」）、
 * `position` はワークプランの位置「3/6」（済んだレーンは空）。`segments` はピルのタブの横棒の元。
 */
export type LaneRowModel = {
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly status: LaneView["status"]
  readonly segments: readonly WorkStripSegment[]
  readonly phaseName: string
  readonly position: string
}

export function laneRowOf(view: LaneView): LaneRowModel {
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
    phaseName: merged ? MERGED_HEADING : view.status === "stopped" ? stoppedHeadingOf(name) : name,
    position: position.kind === "shown" ? position.text : "",
  }
}

/** 「メイン」の行。メインのワークプラン（今の依頼のワークプラン）の今のフェーズと位置を、レーンの行と同じ形で出す。`title` は今の依頼の題。 */
export function mainRowOf(main: LatestWorkPlan, title: string): LaneRowModel {
  const phase = currentPhaseOf(main)
  const { segments, position } = workSegmentsOf(main, { asking: false, finished: false })
  return {
    taskId: MAIN_ROW_ID,
    title,
    mark: LANE_STATUS_LOOK.running.mark,
    status: "running",
    segments,
    phaseName: phase.kind === "phase" ? phase.name : "",
    position: position.kind === "shown" ? position.text : "",
  }
}
