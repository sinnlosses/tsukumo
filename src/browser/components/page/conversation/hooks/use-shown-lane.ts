// 進み具合のプログレスバーに出すレーンを読む口。

import { useCurrentTurnSteps } from "../../../../stores/current-turn-step-list.ts"
import { useSession } from "../../../../stores/session.ts"
import type { ShownLane } from "../domain/shown-lane.ts"
import { turnShownLaneOf } from "../domain/turn-shown-lane.ts"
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
  return turnShownLaneOf(
    { turnStepList, backgroundTasks, workflowSteps, tasks },
    pick,
    content.exchange,
  )
}
