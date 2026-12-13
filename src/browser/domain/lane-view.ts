// 画面が描くレーン（題と状態を足したレーンのワークプラン）と、レーンの状態ごとの印・語・注意の順。
// 進み具合のプログレスバー・「手順」の詳細・狭い画面の手順の一覧が同じ導出を読む。

import type { BackgroundTask } from "../../shared/session-driver/background-task.ts"
import { laneStatusOf } from "../../shared/session/lane-work-plan.ts"
import type { LaneStatus } from "../../shared/session/lane.ts"
import { recordTimeAt } from "../../shared/session/session-record.ts"
import type { TurnLane } from "../../shared/session/turn-step.ts"
import { type LatestWorkPlan, plannedPhasesOf } from "../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../shared/session/workflow-run.ts"
import type { WorkStripMark } from "./work-strip-mark.ts"
import { workflowRunEndOf } from "./workflow-run-elapsed.ts"

/** 画面が描くレーン1本。`title` はメインの並列のフェーズの要素の名前（無ければタスク ID）。 */
export type LaneView = TurnLane & { readonly title: string; readonly status: LaneStatus }

/** レーンの状態の見え方。`attention` は大きいほど注意が要り、「+n」の印はほかのレーンのうち最大のものを描く。`settled` は決着したか。 */
type LaneStatusLook = {
  readonly mark: WorkStripMark
  readonly label: string
  readonly attention: number
  readonly settled: boolean
}

export const LANE_STATUS_LOOK = {
  running: { mark: "dot", label: "動いている", attention: 1, settled: false },
  "awaiting-merge": { mark: "dot", label: "マージ待ち", attention: 2, settled: false },
  merged: { mark: "check", label: "済んだ", attention: 0, settled: true },
  stopped: { mark: "square", label: "止めた", attention: 3, settled: true },
} as const satisfies Record<LaneStatus, LaneStatusLook>

/** 依頼のレーンを開始の順のまま画面の形にする。実行の終わりは、バックグラウンドタスクからその実行が外れたことで読む。 */
export function laneViewsOf(
  lanes: readonly TurnLane[],
  main: LatestWorkPlan,
  backgroundTasks: readonly BackgroundTask[],
): readonly LaneView[] {
  return lanes.map((lane) => ({
    ...lane,
    title: titleOf(lane, main),
    status: laneStatusOf(
      lane,
      !backgroundTasks.some((task) => task.kind === "workflow" && task.taskId === lane.lane.run),
      main,
    ),
  }))
}

/**
 * レーンのフェーズの所要を閉じる時刻。動いているレーンは `countedUntil`。
 * 決着したレーンは実行の終わりで閉じ、エージェントが終わったあとに記録で始まったフェーズ（マージなど）は、その記録の時刻より前で閉じない。
 */
export function laneCountedUntilOf(view: LaneView, run: WorkflowRun, countedUntil: number): number {
  if (!LANE_STATUS_LOOK[view.status].settled) {
    return countedUntil
  }
  const recorded = view.trail.plans.flatMap((record) => {
    const at = recordTimeAt(record.time)
    return at === undefined ? [] : [at]
  })
  return Math.max(workflowRunEndOf(run, countedUntil), ...recorded)
}

function titleOf(lane: TurnLane, main: LatestWorkPlan): string {
  if (main.kind !== "planned") {
    return lane.lane.taskId
  }
  return (
    plannedPhasesOf(main).find((phase) => main.phaseIds[phase.index] === lane.lane.taskId)?.name ??
    lane.lane.taskId
  )
}
