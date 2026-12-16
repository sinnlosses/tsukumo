// 進み具合のプログレスバーの頭のプルダウン（レーンを選ぶ）の、トリガーと一覧の行の中身。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { ShownLane } from "../../../domain/shown-lane.ts"
import { workSegmentsOf } from "../../../domain/work-segment.ts"
import { type LaneRowModel, laneRowOf } from "./lane-row.ts"

export type LanePickOption = LaneRowModel & {
  readonly statusLabel: string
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

export function lanePickModelOf(
  lane: ShownLane,
  runs: readonly WorkflowRun[],
  countedUntil: number,
): LanePickModel {
  if (lane.kind !== "lane") {
    return { kind: "none" }
  }
  const options = lane.views.map((view) => optionOf(view, view === lane.view, runs, countedUntil))
  const selected = optionOf(lane.view, true, runs, countedUntil)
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

function optionOf(
  view: LaneView,
  selected: boolean,
  runs: readonly WorkflowRun[],
  countedUntil: number,
): LanePickOption {
  const look = LANE_STATUS_LOOK[view.status]
  return {
    ...laneRowOf(view, runs, countedUntil),
    statusLabel: look.label,
    selected,
    settled: look.settled,
  }
}
