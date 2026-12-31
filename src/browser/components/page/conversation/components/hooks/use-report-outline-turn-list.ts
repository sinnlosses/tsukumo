// やり取りの並びの材料。本文の左のやり取りの列と、狭い画面の引き出しの「やり取り」のタブが同じものを読む。
// 古い順（末尾が最新）で、集計期間の中のやり取りだけ（`useMainViewTurns`）。

import { zip } from "remeda"

import {
  conversationMoment,
  type TurnResult,
} from "../../../../../../shared/session/conversation-moment.ts"
import { turnAsides } from "../../../../../domain/main-view/main-view-shape.ts"
import { turnTitle } from "../../../../../domain/main-view/turn-title.ts"
import { mainViewTurnsOf, useMainViewTurns } from "../../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../../stores/session.ts"
import { headedSectionIdsOfTurn } from "../../domain/headed-section.ts"
import { hiddenTurnCount } from "../../domain/hidden-turn-count.ts"
import { outlineReportOf, type OutlineReport } from "../../domain/outline-report-row.ts"
import { turnResultsOf } from "../../domain/turn-result.ts"

/** やり取り1件。題・結果・脇の話の数。 */
export type ReportOutlineTurnEntry = {
  readonly id: number
  readonly title: string
  readonly result: TurnResult
  readonly asideCount: number
  /** 本文に見出しのある節の欄の ID。 */
  readonly headedSectionIds: readonly number[]
  readonly report: OutlineReport
}

export function useReportOutlineTurns(): readonly ReportOutlineTurnEntry[] {
  const turns = useMainViewTurns()
  const moment = useSession((session) => conversationMoment(session.state))
  return zip(turns, turnResultsOf(turns, moment)).map(([turn, result]) => ({
    id: turn.id,
    title: turnTitle(turn),
    result,
    asideCount: turnAsides(turn).length,
    headedSectionIds: headedSectionIdsOfTurn(turn),
    report: outlineReportOf(turn),
  }))
}

/** {@link useReportOutlineTurns} の並びより前にあって、並びに出していないやり取りの数。 */
export function useHiddenTurnCount(): number {
  return useSession((session) =>
    hiddenTurnCount(
      session.state.droppedTurnCount,
      session.state.records,
      mainViewTurnsOf(session.state).map((turn) => turn.id),
    ),
  )
}
