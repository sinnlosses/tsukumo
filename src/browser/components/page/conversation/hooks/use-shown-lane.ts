// 進み具合のプログレスバーに出すレーンを読む口。プログレスバー・狭い画面のいまの行が同じ1本を読む。

import { laneViewsOf } from "../../../../domain/lane-view.ts"
import { useCurrentTurnSteps } from "../../../../stores/current-turn-step-list.ts"
import { useSession } from "../../../../stores/session.ts"
import { mainRowShownOf, type ShownLane, shownLaneOf } from "../domain/shown-lane.ts"
import { useLanePick } from "../stores/lane-pick.ts"
import { useMainViewContent } from "../stores/main-view-content.ts"

const NONE = { kind: "none" } as const satisfies ShownLane

export function useShownLane(): ShownLane {
  const turnStepList = useCurrentTurnSteps()
  const content = useMainViewContent((state) => state.content)
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const workflowSteps = useSession((session) => session.state.workflowSteps)
  const tasks = useSession((session) => session.state.tasks)
  const pick = useLanePick((state) => state.pick)

  if (content.kind === "welcome" || turnStepList.kind !== "turn") {
    return NONE
  }
  const views = laneViewsOf(turnStepList.lanes, turnStepList.plan, backgroundTasks, {
    lanes: turnStepList.carriedLanes,
    tasks,
  })
  return shownLaneOf(
    views,
    pick,
    content.exchange,
    workflowSteps,
    mainRowShownOf(views, turnStepList.plan),
  )
}
