// 進み具合のプログレスバーの頭のプルダウン（レーンを選ぶ）の、トリガーと一覧の行の中身。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { currentPhaseOf } from "../../../../../../../shared/session/work-plan.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { WorkStripMark } from "../../../../../../domain/work-strip-mark.ts"
import type { ShownLane } from "../../../domain/shown-lane.ts"
import { workSegmentsOf } from "../../../domain/work-segment.ts"

/**
 * 一覧の行1つ。`phaseName` は今のフェーズの名前（止めたレーンは「<名前>で止めた」、済んだレーンは状態の語）、
 * `position` はそのレーンのワークプランの位置「3/6」（済んだレーンは空）。
 */
export type LanePickOption = {
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly statusLabel: string
  readonly phaseName: string
  readonly position: string
  readonly selected: boolean
  readonly settled: boolean
}

/**
 * レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。`others` はほかのレーンの数と、そのうち最も注意の要る状態の印（ほかのレーンが無ければ無い）。
 * 行はレーンの開始の順。
 */
export type LanePickModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly selected: LanePickOption
      readonly others?: { readonly count: number; readonly mark: WorkStripMark }
      readonly options: readonly LanePickOption[]
    }

export function lanePickModelOf(lane: ShownLane): LanePickModel {
  if (lane.kind !== "lane") {
    return { kind: "none" }
  }
  const options = lane.views.map((view) => optionOf(view, view === lane.view))
  const selected = optionOf(lane.view, true)
  return {
    kind: "lanes",
    selected,
    ...(lane.othersMark === undefined
      ? {}
      : { others: { count: lane.others.length, mark: lane.othersMark } }),
    options,
  }
}

function optionOf(view: LaneView, selected: boolean): LanePickOption {
  const look = LANE_STATUS_LOOK[view.status]
  const { plan } = view
  const phase = currentPhaseOf(plan)
  const name = phase.kind === "phase" ? phase.name : ""
  const merged = view.status === "merged"
  const position = workSegmentsOf(plan, { asking: false, finished: merged }).position
  return {
    taskId: view.lane.taskId,
    title: view.title,
    mark: look.mark,
    statusLabel: look.label,
    phaseName: merged ? look.label : view.status === "stopped" ? `${name}で止めた` : name,
    position: position.kind === "shown" ? position.text : "",
    selected,
    settled: look.settled,
  }
}
