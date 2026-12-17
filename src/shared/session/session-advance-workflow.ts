// ワークフロースクリプトの手順と写し、レーンのイベントを畳んで次のセッションの姿を返す純粋関数。

import { laneWorkPlanRecords } from "./lane-work-plan.ts"
import type { SessionEvent } from "./session-event.ts"
import type { SessionState } from "./session-state.ts"
import { foldWorkflowEvent } from "./workflow-event-fold.ts"

export function advanceByWorkflowStep(
  state: SessionState,
  event: Extract<
    SessionEvent,
    { readonly kind: "workflow-step-started" | "workflow-step-finished" }
  >,
  at: number,
): SessionState {
  return { ...state, ...foldWorkflowEvent(state, event, at) }
}

/** 写しを差し替え、写しで今のワークプラン（レーンの実行ならそのレーンのワークプラン）が進んだらその記録を登録する。 */
export function advanceByWorkflowProgress(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "workflow-progress" }>,
  at: number,
): SessionState {
  const added = laneWorkPlanRecords(state.records, event, at)
  return {
    ...state,
    ...foldWorkflowEvent(state, event, at),
    records: added.length === 0 ? state.records : [...state.records, ...added],
  }
}

/** レーンの開始と返却で、変わったレーンのワークプランの記録を登録する。 */
export function advanceByLaneEvent(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "lane-started" | "lane-returned" }>,
  at: number,
): SessionState {
  const added = laneWorkPlanRecords(state.records, event, at)
  return { ...state, records: added.length === 0 ? state.records : [...state.records, ...added] }
}
