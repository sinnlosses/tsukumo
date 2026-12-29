// 狭い画面のいまの行のロジック。いまのやり取りの手順とバックグラウンドタスクから `nowLineOf` を引く。

import { isTurnCounting } from "../../../../../../../shared/session/turn-elapsed.ts"
import { reportDraftingOf } from "../../../../../../../shared/session/turn-progress.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { currentTurnStepsOf } from "../../../../../../stores/current-turn-step-list.ts"
import { shownActivitySourceOf, shownPhaseNamesOf } from "../../../domain/shown-lane.ts"
import { turnShownLaneOf } from "../../../domain/turn-shown-lane.ts"
import { workActivityOf } from "../../../domain/work-activity.ts"
import { useShownSession } from "../../../hooks/use-shown-session.ts"
import { useLanePick } from "../../../stores/lane-pick.ts"
import { useMainViewContent } from "../../../stores/main-view-content.ts"
import { nowLineOf, type NowLine } from "../domain/now-line.ts"

export function useNowLine(): NowLine {
  const turnStepList = useShownSession(currentTurnStepsOf)
  const content = useMainViewContent((state) => state.content)
  const pick = useLanePick((state) => state.pick)
  const tasks = useShownSession((state) => state.tasks)
  const turn = useShownSession((state) => state.turn)
  const pending = useShownSession((state) => state.pending)
  const reportDrafting = useShownSession((state) => reportDraftingOf(state.sdkTurn))
  const backgroundTasks = useShownSession((state) => state.backgroundTasks)
  const workflowSteps = useShownSession((state) => state.workflowSteps)
  const workflowProgress = useShownSession((state) => state.workflowProgress)
  const apiTrouble = useShownSession((state) => state.apiTrouble)
  const records = useShownSession((state) => state.records)
  const cwd = useShownSession((state) => state.cwd)
  const now = useNowWhile(isTurnCounting(turn, backgroundTasks.length))

  if (content.kind === "welcome" || turnStepList.kind !== "turn") {
    return { kind: "none" }
  }
  const lane = turnShownLaneOf(
    { turnStepList, backgroundTasks, workflowSteps, tasks },
    pick,
    content.exchange,
  )

  return nowLineOf(
    workActivityOf(
      shownActivitySourceOf(lane, {
        turnStepList,
        firstPending: pending[0],
        reportDrafting,
        backgroundTasks,
        workflowSteps,
        workflowProgress,
        turn,
        apiTrouble,
        records,
        phaseNames: shownPhaseNamesOf(lane, turnStepList.plan),
        now,
        ...(cwd === undefined ? {} : { cwd }),
      }),
    ),
    backgroundTasks,
  )
}
