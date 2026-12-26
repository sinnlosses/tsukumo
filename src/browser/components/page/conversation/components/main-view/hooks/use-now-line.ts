// 狭い画面のいまの行のロジック。いまのやり取りの手順とバックグラウンドタスクから `nowLineOf` を引く。

import { isTurnCounting } from "../../../../../../../shared/session/turn-elapsed.ts"
import { reportDraftingOf } from "../../../../../../../shared/session/turn-progress.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useCurrentTurnSteps } from "../../../../../../stores/current-turn-step-list.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { shownActivitySourceOf, shownPhaseNamesOf } from "../../../domain/shown-lane.ts"
import { workActivityOf } from "../../../domain/work-activity.ts"
import { useShownLane } from "../../../hooks/use-shown-lane.ts"
import { nowLineOf, type NowLine } from "../domain/now-line.ts"

export function useNowLine(): NowLine {
  const turnStepList = useCurrentTurnSteps()
  const lane = useShownLane()
  const turn = useSession((session) => session.state.turn)
  const pending = useSession((session) => session.state.pending)
  const reportDrafting = useSession((session) => reportDraftingOf(session.state.sdkTurn))
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const workflowSteps = useSession((session) => session.state.workflowSteps)
  const workflowProgress = useSession((session) => session.state.workflowProgress)
  const apiTrouble = useSession((session) => session.state.apiTrouble)
  const records = useSession((session) => session.state.records)
  const cwd = useSession((session) => session.state.cwd)
  const now = useNowWhile(isTurnCounting(turn, backgroundTasks.length))

  if (turnStepList.kind !== "turn") {
    return { kind: "none" }
  }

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
