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
 * ほかのレーン1本の印。動いているレーン（マージ待ちも）は横棒で、`fill` は区間の数に対する済んだ区間の割合（0〜1。区間の中の進みは記録に無い）。
 * 済んだレーンはチェック、止めたレーンは四角。
 */
export type OtherLaneMark =
  | { readonly kind: "bar"; readonly taskId: LaneTaskId; readonly fill: number }
  | { readonly kind: "check"; readonly taskId: LaneTaskId }
  | { readonly kind: "square"; readonly taskId: LaneTaskId }

/**
 * レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。`others` はほかのレーンの印（開始の順。ほかのレーンが無ければ無い）と、
 * 状態ごとの数を言う読み上げの文。行はレーンの開始の順。
 */
export type LanePickModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly selected: LanePickOption
      readonly others?: { readonly marks: readonly OtherLaneMark[]; readonly summary: string }
      readonly options: readonly LanePickOption[]
    }

export function lanePickModelOf(lane: ShownLane): LanePickModel {
  if (lane.kind !== "lane") {
    return { kind: "none" }
  }
  const options = lane.views.map((view) => optionOf(view, view === lane.view))
  const selected = optionOf(lane.view, true)
  const marks = lane.others.map(otherMarkOf)
  return {
    kind: "lanes",
    selected,
    ...(marks.length === 0 ? {} : { others: { marks, summary: othersSummaryOf(lane.others) } }),
    options,
  }
}

function otherMarkOf(view: LaneView): OtherLaneMark {
  const { taskId } = view.lane
  switch (view.status) {
    case "merged":
      return { kind: "check", taskId }
    case "stopped":
      return { kind: "square", taskId }
    case "running":
    case "awaiting-merge": {
      const { segments } = workSegmentsOf(view.plan, { asking: false, finished: false })
      const done = segments.filter((segment) => segment.state === "done").length
      return { kind: "bar", taskId, fill: segments.length === 0 ? 0 : done / segments.length }
    }
  }
}

function othersSummaryOf(others: readonly LaneView[]): string {
  const statuses = [
    "running",
    "awaiting-merge",
    "stopped",
    "merged",
  ] as const satisfies readonly LaneView["status"][]
  const shown = statuses.flatMap((status) => {
    const count = others.filter((view) => view.status === status).length
    return count === 0 ? [] : [`${LANE_STATUS_LOOK[status].label} ${String(count)}`]
  })
  return `ほかに ${String(others.length)} レーン。${shown.join("・")}`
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
