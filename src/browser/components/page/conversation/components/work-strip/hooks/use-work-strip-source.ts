// 進み具合のプログレスバーの各フックが読む源。購読と区間の計算をここに集め、帯を出さない場面を `hidden` に畳む。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { StampedPendingAsk } from "../../../../../../../shared/session-driver/pending-ask.ts"
import { conversationMoment } from "../../../../../../../shared/session/conversation-moment.ts"
import type { MainViewTurn } from "../../../../../../../shared/session/main-view-shape.ts"
import type { TurnProgress } from "../../../../../../../shared/session/turn-progress.ts"
import type { TurnStepList } from "../../../../../../../shared/session/turn-step.ts"
import {
  finishedPhaseCount,
  type LatestWorkPlan,
  phaseCount,
} from "../../../../../../../shared/session/work-plan.ts"
import { isTurnCounting } from "../../../../../../domain/turn-elapsed.ts"
import { usePhoneWidth } from "../../../../../../hooks/use-phone-width.ts"
import { useCurrentTurnSteps } from "../../../../../../stores/current-turn-step-list.ts"
import { useMainViewTurns } from "../../../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../../../stores/session.ts"
import type { WorkStripResult } from "../../../domain/turn-result-mark.ts"
import { turnResultsOf, type TurnResult } from "../../../domain/turn-result.ts"
import {
  workSegmentsOf,
  type WorkStripPosition,
  type WorkStripSegment,
} from "../../../domain/work-segment.ts"
import { useMainViewContent } from "../../../stores/main-view-content.ts"

/**
 * `hidden` は迎える場面・依頼の記録が無いとき・帯の状態が決まらないとき。
 * `counting` は経過を数えているあいだで、各フックの時計の刻みの条件。
 */
export type WorkStripSource =
  | { readonly kind: "hidden"; readonly counting: boolean }
  | {
      readonly kind: "shown"
      readonly counting: boolean
      readonly exchange: number
      readonly working: boolean
      readonly turnStepList: Extract<TurnStepList, { readonly kind: "turn" }>
      readonly segments: readonly WorkStripSegment[]
      readonly position: WorkStripPosition
      readonly result: WorkStripResult
      /** 縦線の右にいまの手順の一文を出すか。広い画面で、局面が work のあいだだけ。 */
      readonly nowStatement: boolean
      readonly pending: readonly StampedPendingAsk[]
      readonly turn: TurnProgress
      readonly backgroundTasks: readonly BackgroundTask[]
      readonly phoneWidth: boolean
      readonly newestTurn?: MainViewTurn
    }

export function useWorkStripSource(): WorkStripSource {
  const turnStepList = useCurrentTurnSteps()
  const content = useMainViewContent((state) => state.content)
  const turn = useSession((session) => session.state.turn)
  const pending = useSession((session) => session.state.pending)
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const moment = useSession((session) => conversationMoment(session.state))
  const turns = useMainViewTurns()
  const phoneWidth = usePhoneWidth()
  const counting = isTurnCounting(turn, backgroundTasks.length)

  if (content.kind === "welcome" || turnStepList.kind !== "turn") {
    return { kind: "hidden", counting }
  }
  const working = content.kind === "work"
  const { plan } = turnStepList
  const result = stripResultOf(turnResultsOf(turns, moment).at(-1) ?? "no-report", working, plan, {
    leftToBackground: turn.kind !== "running" && pending.length === 0 && backgroundTasks.length > 0,
  })
  if (result === undefined) {
    return { kind: "hidden", counting }
  }
  const { segments, position } = workSegmentsOf(plan, {
    asking: working && pending[0] !== undefined,
    finished: !working,
  })
  const newestTurn = turns.at(-1)
  return {
    kind: "shown",
    counting,
    exchange: content.exchange,
    working,
    turnStepList,
    segments,
    position,
    result,
    nowStatement: !phoneWidth && moment === "work",
    pending,
    turn,
    backgroundTasks,
    phoneWidth,
    ...(newestTurn === undefined ? {} : { newestTurn }),
  }
}

/**
 * 最新のやり取りの結果から、チップの状態。出さないなら undefined。
 * 閉じたのに本文が無いやり取りは、ワークプランがあればフェーズの進みから（途中なら止めた、全部済みなら完了）、無ければ出さない。
 */
function stripResultOf(
  newest: TurnResult,
  working: boolean,
  plan: LatestWorkPlan,
  { leftToBackground }: { readonly leftToBackground: boolean },
): WorkStripResult | undefined {
  if (working) {
    if (newest === "awaiting-answer") {
      return newest
    }
    return leftToBackground ? "background" : "working"
  }
  if (newest !== "no-report") {
    return newest
  }
  if (plan.kind !== "planned") {
    return undefined
  }
  return finishedPhaseCount(plan) < phaseCount(plan.phases) ? "stopped" : "done"
}
