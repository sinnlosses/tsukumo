// 姿1つから読んだ依頼の手順とバックグラウンドタスクから、進み具合のプログレスバーに出すレーンを決める。

import type { TaskSummaryResult } from "../../../../../shared/repository/task-summary.ts"
import type { LanePick } from "../stores/lane-pick.ts"
import { laneViewsOf } from "./lane-view.ts"
import { mainRowShownOf, shownLaneOf, type ShownLane } from "./shown-lane.ts"
import type { WorkActivitySource } from "./work-source-pick.ts"

type TurnShownLaneSource = Pick<
  WorkActivitySource,
  "turnStepList" | "backgroundTasks" | "workflowSteps"
> & { readonly tasks: TaskSummaryResult }

export function turnShownLaneOf(
  source: TurnShownLaneSource,
  pick: LanePick,
  exchange: number,
): ShownLane {
  const { turnStepList, backgroundTasks, workflowSteps, tasks } = source
  const views = laneViewsOf(turnStepList.lanes, turnStepList.plan, backgroundTasks, {
    lanes: turnStepList.carriedLanes,
    tasks,
  })
  return shownLaneOf(views, pick, exchange, workflowSteps, mainRowShownOf(views, turnStepList.plan))
}
