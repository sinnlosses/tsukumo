// 画面が描くレーン（題と状態を足したレーンのワークプラン）と、レーンの状態ごとの印・語。
// 進み具合のプログレスバー・「手順」の詳細・狭い画面の手順の一覧が同じ導出を読む。

import type { BackgroundTask } from "../../shared/session-driver/background-task.ts"
import { laneStatusOf } from "../../shared/session/lane-work-plan.ts"
import type { LaneStatus } from "../../shared/session/lane.ts"
import { recordTimeAt } from "../../shared/session/session-record.ts"
import type { TurnLane } from "../../shared/session/turn-step.ts"
import { type LatestWorkPlan, plannedPhasesOf } from "../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../shared/session/workflow-run.ts"
import type { MeasuredTime } from "../../shared/utils/elapsed-time.ts"
import type { WorkStripMark } from "./work-strip-mark.ts"
import { workflowRunEndOf } from "./workflow-run-elapsed.ts"

/** 画面が描くレーン1本。`title` はメインの並列のフェーズの要素の名前（無ければタスク ID）。 */
export type LaneView = TurnLane & { readonly title: string; readonly status: LaneStatus }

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

function titleOf(lane: TurnLane, main: LatestWorkPlan): string {
  if (main.kind !== "planned") {
    return lane.lane.taskId
  }
  return (
    plannedPhasesOf(main).find((phase) => main.phaseIds[phase.index] === lane.lane.taskId)?.name ??
    lane.lane.taskId
  )
}
