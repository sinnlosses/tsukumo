// ワークフローの手順と写し、レーンと委譲、バックグラウンドタスクのイベントを畳む表。

import { seatStartedLane } from "./lane-seat.ts"
import { laneWorkPlanRecords } from "./lane-work-plan.ts"
import { keepState, type SessionEventFoldsOf } from "./session-advance-fold-table.ts"
import type { SessionEvent } from "./session-event.ts"
import { workPlanRecords } from "./session-record-edit.ts"
import type { SessionState } from "./session-state.ts"
import { notifyBackgroundEnd } from "./tool-record.ts"
import { foldWorkflowEvent } from "./workflow-event-fold.ts"
import { markEndedWorkflowRuns, withWorkflowRunSpeech } from "./workflow-run.ts"
import { workflowItemsOfTasks } from "./workflow-step.ts"

export const LANE_FOLDS = {
  "delegate-handed-back": keepState,
  "workflow-started": keepState,
  "task-notified": keepState,
  "workflow-step-started": advanceByWorkflowStep,
  "workflow-step-finished": advanceByWorkflowStep,
  "workflow-progress": advanceByWorkflowProgress,
  "lane-started": advanceByLaneEvent,
  "lane-returned": advanceByLaneEvent,
  "lane-speech": (state, { lane, text, expression }) => ({
    ...state,
    workflowRuns: withWorkflowRunSpeech(state.workflowRuns, lane.run, { text, expression }),
  }),
  "delegate-returned": (state, event, at) => {
    const added = workPlanRecords(state.records, event, at)
    return { ...state, records: added.length === 0 ? state.records : [...state.records, ...added] }
  },
  // 駆動が送り出す手前で捨てる。
  "delegate-progress": keepState,
  "background-tool-finished": (state, event, at) => notifyBackgroundEnd(state, event.toolUseId, at),
  "background-tasks-changed": (state, event, at) => ({
    ...state,
    backgroundTasks: event.tasks,
    ...(state.backgroundTasks.length > 0 &&
      event.tasks.length === 0 && { backgroundTasksEmptiedAt: at }),
    workflowSteps: workflowItemsOfTasks(state.workflowSteps, event.tasks),
    workflowProgress: workflowItemsOfTasks(state.workflowProgress, event.tasks),
    workflowRuns: markEndedWorkflowRuns(state.workflowRuns, event.tasks),
  }),
} satisfies SessionEventFoldsOf<
  | "delegate-handed-back"
  | "workflow-started"
  | "task-notified"
  | "workflow-step-started"
  | "workflow-step-finished"
  | "workflow-progress"
  | "lane-started"
  | "lane-returned"
  | "lane-speech"
  | "delegate-returned"
  | "delegate-progress"
  | "background-tool-finished"
  | "background-tasks-changed"
>

function advanceByWorkflowStep(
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
function advanceByWorkflowProgress(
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
function advanceByLaneEvent(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "lane-started" | "lane-returned" }>,
  at: number,
): SessionState {
  const added = laneWorkPlanRecords(state.records, event, at)
  return {
    ...state,
    records: added.length === 0 ? state.records : [...state.records, ...added],
    ...(event.kind === "lane-started" && {
      laneSeats: seatStartedLane(state, event.lane.taskId),
    }),
  }
}
