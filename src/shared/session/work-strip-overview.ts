// 進み具合のプログレスバーの概況（状態・見出し・下線の区間と位置・目安の残り・経過の起点）を、セッションの今の姿と時計から組む。
// ページだけの入力（中身が働く姿か・出しているレーン・狭い画面か）は `WorkStripView` で受け、レーンの選択や畳みはここに入れない。

import type { TurnResult } from "./conversation-moment.ts"
import { phaseDurations } from "./phase-duration.ts"
import { type RemainingEstimate, remainingEstimateOf } from "./remaining-estimate.ts"
import type { SessionState } from "./session-state.ts"
import {
  FINISHED_LABEL,
  turnCountedUntil,
  type TurnElapsedOrigin,
  turnElapsedLabel,
  turnElapsedOriginOf,
} from "./turn-elapsed.ts"
import { currentWorkPlan } from "./work-plan-fold.ts"
import { currentWorkPlanTrail, type WorkPlanTrail } from "./work-plan-trail.ts"
import { currentPhaseOf, finishedPhaseCount, type LatestWorkPlan, phaseCount } from "./work-plan.ts"
import { workSegmentsOf, type WorkStripPosition, type WorkStripSegment } from "./work-segment.ts"
import {
  type LaneSettle,
  type WorkStripResult,
  type WorkStripStatus,
  workStripStatusOf,
} from "./work-strip-status.ts"

/**
 * 概況の元。最新のやり取りの結果は呼ぶ側が `newestTurnResultOf` で求める
 * （ページは書きかけの1字ごとに帯を描き直さないよう、結果だけを購読して渡す）。
 */
export type WorkStripOverviewSource = Pick<
  SessionState,
  "records" | "pending" | "backgroundTasks" | "turn"
> & {
  readonly newestResult: TurnResult
}

/**
 * 概況のうちページだけが決める入力。
 * `working` は中身が働く姿か（閉じたあとの続きのターンでもレポートのまま保つのはページの遷移）、`narrow` は狭い画面か（目安を伏せる）。
 * `lane` は出しているレーン。無ければメインのワークプランを出す。
 */
export type WorkStripView = {
  readonly working: boolean
  readonly narrow: boolean
  readonly lane?: {
    readonly plan: LatestWorkPlan
    readonly trail: WorkPlanTrail
    readonly settle: LaneSettle
  }
}

/**
 * 経過の字は組まず、添える語と起点だけを持つ（字はページが時計の刻みで `elapsedTextAt` で組む）。
 */
export type WorkStripElapsed = {
  readonly word: string
  readonly origin: TurnElapsedOrigin
}

/** `hidden` は迎える場面・依頼の記録が無いとき・帯の状態が決まらないとき。 */
export type WorkStripOverview =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "shown"
      readonly result: WorkStripResult
      readonly status: WorkStripStatus
      readonly segments: readonly WorkStripSegment[]
      readonly position: WorkStripPosition
      /** 閉じたあと・狭い画面・決着したレーンでは `none`。 */
      readonly estimate: RemainingEstimate
      readonly elapsed: WorkStripElapsed
    }

const HIDDEN = { kind: "hidden" } as const satisfies WorkStripOverview

const OPEN = { kind: "open" } as const satisfies LaneSettle

const NO_ESTIMATE = { kind: "none" } as const satisfies RemainingEstimate

export function workStripOverviewOf(
  source: WorkStripOverviewSource,
  view: WorkStripView,
  now: number,
): WorkStripOverview {
  const { records, pending, backgroundTasks, turn } = source
  if (!records.some((record) => record.kind === "request")) {
    return HIDDEN
  }
  const { working } = view
  const plan = currentWorkPlan(records)
  const result = stripResultOf(source.newestResult, working, plan, {
    leftToBackground: turn.kind !== "running" && pending.length === 0 && backgroundTasks.length > 0,
  })
  if (result === undefined) {
    return HIDDEN
  }
  const shown =
    view.lane === undefined
      ? { plan, trail: currentWorkPlanTrail(records), settle: OPEN }
      : view.lane
  const asking = pending[0] !== undefined
  // 閉じたあとの続きのターンは `working` が偽のまま進むので、中身の姿ではなく結果で済みを決める。
  const finished = !(working || asking || result === "working" || result === "background")
  const { segments, position } =
    view.lane === undefined
      ? workSegmentsOf(plan, { asking, finished })
      : workSegmentsOf(shown.plan, {
          asking: false,
          finished: finished || shown.settle.kind === "merged",
        })
  const nowPhase = currentPhaseOf(shown.plan)
  const status = workStripStatusOf({
    result,
    phaseName: nowPhase.kind === "phase" ? nowPhase.name : "",
    pending,
    laneSettle: shown.settle,
  })
  const countedUntil = turnCountedUntil(turn, backgroundTasks.length, now)
  const estimate =
    working && shown.plan.kind === "planned"
      ? remainingEstimateOf({
          rows: phaseDurations(shown.trail, { kind: "stamped", at: countedUntil }, "none"),
          current: shown.plan.current,
          rangePending: shown.plan.delegatedRange.kind === "pending",
          shown:
            (result === "working" || result === "background") &&
            !view.narrow &&
            shown.settle.kind === "open",
        })
      : NO_ESTIMATE
  return {
    kind: "shown",
    result,
    status,
    segments,
    position,
    estimate,
    elapsed: {
      word: result === "failed" ? FINISHED_LABEL : turnElapsedLabel(turn, backgroundTasks.length),
      origin: turnElapsedOriginOf(turn, backgroundTasks.length),
    },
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
