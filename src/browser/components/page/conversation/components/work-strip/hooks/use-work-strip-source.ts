// 進み具合のプログレスバーの各フックが読む源。購読と区間の計算をここに集め、帯を出さない場面を `hidden` に畳む。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { StampedPendingAsk } from "../../../../../../../shared/session-driver/pending-ask.ts"
import {
  conversationMoment,
  newestTurnResultOf,
} from "../../../../../../../shared/session/conversation-moment.ts"
import type { LaneStatus } from "../../../../../../../shared/session/lane.ts"
import { isTurnCounting } from "../../../../../../../shared/session/turn-elapsed.ts"
import type { TurnProgress } from "../../../../../../../shared/session/turn-progress.ts"
import type { WorkPlanTrail } from "../../../../../../../shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../../../../../shared/session/work-plan.ts"
import {
  workSegmentsOf,
  type WorkStripPosition,
  type WorkStripSegment,
} from "../../../../../../../shared/session/work-segment.ts"
import {
  type WorkStripOverview,
  workStripOverviewOf,
} from "../../../../../../../shared/session/work-strip-overview.ts"
import type {
  LaneSettle,
  WorkStripResult,
} from "../../../../../../../shared/session/work-strip-status.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import type { LaneView } from "../../../../../../domain/lane-view.ts"
import type { MainViewTurn } from "../../../../../../domain/main-view/main-view-shape.ts"
import type { TurnStep, TurnStepList } from "../../../../../../domain/turn-step.ts"
import { usePhoneWidth } from "../../../../../../hooks/use-phone-width.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useCurrentTurnSteps } from "../../../../../../stores/current-turn-step-list.ts"
import { useMainViewTurns } from "../../../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../../../stores/session.ts"
import type { ShownLane } from "../../../domain/shown-lane.ts"
import { useShownLane } from "../../../hooks/use-shown-lane.ts"
import { useMainViewContent } from "../../../stores/main-view-content.ts"
import { laneStopReasonOf } from "../domain/lane-stop-reason.ts"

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
      readonly lane: ShownLane
      readonly shownPlan: ShownPlan
      /** `shownPlan` の区間と位置。 */
      readonly segments: readonly WorkStripSegment[]
      readonly position: WorkStripPosition
      /** 「手順」の詳細のメインの行の元。メインのワークプランの区間で、レーンを出していなければ `segments` と同じ値。 */
      readonly mainSegments: readonly WorkStripSegment[]
      readonly result: WorkStripResult
      /** `result`・`segments`・`position` はここから取った値。 */
      readonly overview: Extract<WorkStripOverview, { readonly kind: "shown" }>
      /** 縦線の右にいまの手順の一文を出すか。広い画面で、局面が work のあいだだけ。決着したレーンを出しているあいだは出さない。 */
      readonly nowStatement: boolean
      readonly pending: readonly StampedPendingAsk[]
      readonly turn: TurnProgress
      readonly backgroundTasks: readonly BackgroundTask[]
      readonly phoneWidth: boolean
      readonly newestTurn?: MainViewTurn
    }

/**
 * プログレスバーが描くワークプラン。レーンを出していなければメインのワークプランと依頼の手順、
 * 出していればそのレーンのワークプランで、手順は空（依頼の手順はメインのワークプランのフェーズに結ばれ、レーンのフェーズを指さない）。
 * `settle` はレーンの決着で、止めたレーンは今の区間を縁だけで、済んだレーンは全部の区間を済みで描き、どちらも目安の残りといまの手順の一文を出さない。
 */
export type ShownPlan = {
  readonly plan: LatestWorkPlan
  readonly trail: WorkPlanTrail
  readonly steps: readonly TurnStep[]
  readonly settle: ShownPlanSettle
}

/** 出しているワークプランの決着。`open` はメインのワークプランか、決着していないレーン。 */
export type ShownPlanSettle = "open" | Extract<LaneStatus, "stopped" | "merged">

export function useWorkStripSource(): WorkStripSource {
  const turnStepList = useCurrentTurnSteps()
  const lane = useShownLane()
  const content = useMainViewContent((state) => state.content)
  const turn = useSession((session) => session.state.turn)
  const pending = useSession((session) => session.state.pending)
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const records = useSession((session) => session.state.records)
  const workflowRuns = useSession((session) => session.state.workflowRuns)
  const moment = useSession((session) => conversationMoment(session.state))
  const newestResult = useSession((session) => newestTurnResultOf(session.state))
  const turns = useMainViewTurns()
  const phoneWidth = usePhoneWidth()
  const counting = isTurnCounting(turn, backgroundTasks.length)
  const now = useNowWhile(counting)
  const working = content.kind === "work"
  const overview = workStripOverviewOf(
    { records, pending, backgroundTasks, turn, newestResult },
    {
      working,
      narrow: phoneWidth,
      ...(lane.kind === "lane"
        ? {
            lane: {
              plan: lane.view.plan,
              trail: lane.view.trail,
              settle: laneSettleOf(lane.view, workflowRuns),
            },
          }
        : {}),
    },
    now,
  )

  if (content.kind === "welcome" || turnStepList.kind !== "turn") {
    return { kind: "hidden", counting }
  }
  if (overview.kind === "hidden") {
    return { kind: "hidden", counting }
  }
  const { plan } = turnStepList
  const { result, segments, position } = overview
  const asking = working && pending[0] !== undefined
  const main = workSegmentsOf(plan, { asking, finished: !working })
  const shownPlan: ShownPlan =
    lane.kind === "lane"
      ? { plan: lane.view.plan, trail: lane.view.trail, steps: [], settle: settleOf(lane.view) }
      : { plan, trail: turnStepList.trail, steps: turnStepList.steps, settle: "open" }
  const newestTurn = turns.at(-1)
  return {
    kind: "shown",
    counting,
    exchange: content.exchange,
    working,
    turnStepList,
    lane,
    shownPlan,
    segments,
    position,
    mainSegments: main.segments,
    result,
    overview,
    nowStatement: !phoneWidth && moment === "work" && shownPlan.settle === "open",
    pending,
    turn,
    backgroundTasks,
    phoneWidth,
    ...(newestTurn === undefined ? {} : { newestTurn }),
  }
}

function settleOf(view: LaneView): ShownPlanSettle {
  return view.status === "stopped" || view.status === "merged" ? view.status : "open"
}

function laneSettleOf(view: LaneView, runs: readonly WorkflowRun[]): LaneSettle {
  switch (settleOf(view)) {
    case "stopped":
      return { kind: "stopped", reason: laneStopReasonOf(view, runs) }
    case "merged":
      return { kind: "merged" }
    case "open":
      return { kind: "open" }
  }
}
