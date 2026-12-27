// 画面が描くレーン（題と状態を足したレーンのワークプラン）と、レーンの状態ごとの印・語。
// 進み具合のプログレスバーと「手順」の詳細が同じ導出を読む。

import type { TaskSummaryResult } from "../../../../../shared/repository/task-summary.ts"
import type { BackgroundTask } from "../../../../../shared/session-driver/background-task.ts"
import {
  laneMergedInMain,
  laneStatusOf,
  laneTitleOf,
  taskMergedIn,
} from "../../../../../shared/session/lane-work-plan.ts"
import type { LaneStatus } from "../../../../../shared/session/lane.ts"
import { type LaneOrigin, recordTimeAt } from "../../../../../shared/session/session-record.ts"
import type { LatestWorkPlan } from "../../../../../shared/session/work-plan.ts"
import type { WorkStripMark } from "../../../../../shared/session/work-strip-mark.ts"
import type { WorkflowRun } from "../../../../../shared/session/workflow-run.ts"
import type { MeasuredTime } from "../../../../../shared/utils/elapsed-time.ts"
import type { CarriedTurnLane, TurnLane } from "../../../../domain/turn-step.ts"
import { workflowRunEndOf } from "./workflow-run-elapsed.ts"

/**
 * 画面が描くレーン1本。`title` はメインの並列のフェーズの要素の名前（無ければタスク ID）。
 * `origin` は前の依頼から持ち越したレーンの起点の依頼で、今の依頼のレーンには無い。
 */
export type LaneView = TurnLane & {
  readonly title: string
  readonly status: LaneStatus
  readonly origin?: LaneOrigin
}

/** レーンの状態の見え方。`settled` は決着したか。 */
type LaneStatusLook = {
  readonly mark: WorkStripMark
  readonly label: string
  readonly settled: boolean
}

export const LANE_STATUS_LOOK = {
  running: { mark: "dot", label: "動いている", settled: false },
  "awaiting-merge": { mark: "dot", label: "マージ待ち", settled: false },
  merged: { mark: "check", label: "済んだ", settled: true },
  stopped: { mark: "square", label: "止めた", settled: true },
} as const satisfies Record<LaneStatus, LaneStatusLook>

/**
 * 依頼のレーンを開始の順のまま画面の形にし、持ち越したレーンを続ける。実行の終わりは、バックグラウンドタスクからその実行が外れたことで読む。
 * 持ち越したレーンのマージは、今の依頼のメインでなくタスク一覧で読む。
 */
export function laneViewsOf(
  lanes: readonly TurnLane[],
  main: LatestWorkPlan,
  backgroundTasks: readonly BackgroundTask[],
  carried?: { readonly lanes: readonly CarriedTurnLane[]; readonly tasks: TaskSummaryResult },
): readonly LaneView[] {
  const ended = (lane: TurnLane | CarriedTurnLane): boolean =>
    !backgroundTasks.some((task) => task.kind === "workflow" && task.taskId === lane.lane.run)
  const own = lanes.map((lane): LaneView => ({
    ...lane,
    title: laneTitleOf(main, lane.lane.taskId),
    status: laneStatusOf(lane, ended(lane), laneMergedInMain(main, lane.lane.taskId)),
  }))
  if (carried === undefined) {
    return own
  }
  const carriedViews = carried.lanes.map((lane): LaneView => ({
    lane: lane.lane,
    plan: lane.plan,
    trail: lane.trail,
    title: lane.title,
    origin: lane.origin,
    status: laneStatusOf(lane, ended(lane), taskMergedIn(carried.tasks, lane.lane.taskId)),
  }))
  return [...own, ...carriedViews]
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

/**
 * 決着したレーンのフェーズの所要。段に入った記録の時刻と決着の時刻が同じだと 0 ミリ秒に閉じるが、それは測れた所要ではないので不明にする。
 * 動いているレーンの 0 は経過なのでそのまま。
 */
export function laneMeasuredOf(view: LaneView, duration: MeasuredTime): MeasuredTime {
  return LANE_STATUS_LOOK[view.status].settled &&
    duration.kind === "known" &&
    duration.milliseconds === 0
    ? { kind: "unknown" }
    : duration
}
