// レーンが2本（T-a・T-b）ある依頼の、状態ごとのイベントの並び。

import type { BackgroundTask } from "../../src/shared/session-driver/background-task.ts"
import type { Lane } from "../../src/shared/session/lane.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import type {
  WorkflowAgentState,
  WorkflowAgentStopReason,
} from "../../src/shared/session/workflow-step.ts"
import { LANE_PLAN, laneOf } from "./lane.ts"
import { requestEvent } from "./session-event.ts"
import { checkedToolUseId } from "./tool-use-id.ts"
import { bashStarted } from "./work-strip-event.ts"

const LANE_A = laneOf("T-a", "wf-a")
const LANE_B = laneOf("T-b", "wf-b")

const MAIN_PLAN: SessionEvent = {
  kind: "work-plan",
  phases: ["架空の着手", ["架空の索引の作り直し", "架空の並び順の調整"], "架空のマージ"],
  phaseIds: ["prep", "T-a", "T-b", "merge"],
  current: 1,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
}

const workflowOf = (lane: Lane): BackgroundTask => ({
  taskId: lane.run,
  kind: "workflow",
  description: `架空の流れ ${lane.taskId}`,
})

const progressOf = (
  lane: Lane,
  phaseTitle: string,
  state: WorkflowAgentState = "progress",
  stopReason?: WorkflowAgentStopReason,
): SessionEvent => ({
  kind: "workflow-progress",
  progress: {
    taskId: lane.run,
    phases: [],
    agents: [
      {
        index: 0,
        agentId: `agent-${lane.taskId}`,
        label: `架空の実装役 ${lane.taskId}`,
        phaseTitle,
        state,
        startedAt: 0,
        ...(stopReason === undefined ? {} : { stopReason }),
      },
    ],
  },
})

const stepStarted = (lane: Lane, id: string): SessionEvent => ({
  kind: "workflow-step-started",
  agentId: `agent-${lane.taskId}`,
  toolUseId: checkedToolUseId(id),
  name: "Read",
  input: { file_path: `/架空/${id}.ts` },
  cwd: `/架空/作業/${lane.taskId}`,
})

/** レーン2本が実装にいて、T-a の手順が後から始まった依頼。 */
export const BOTH_RUNNING: readonly SessionEvent[] = [
  requestEvent(),
  MAIN_PLAN,
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A), workflowOf(LANE_B)] },
  { kind: "lane-started", lane: LANE_A, plan: LANE_PLAN },
  { kind: "lane-started", lane: LANE_B, plan: LANE_PLAN },
  progressOf(LANE_A, "impl-1"),
  progressOf(LANE_B, "impl-1"),
  stepStarted(LANE_B, "tu-b"),
  stepStarted(LANE_A, "tu-a"),
]

/** T-b の実行が実装のまま終わった（止めた）依頼。 */
export const B_STOPPED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  progressOf(LANE_B, "impl-1", "done"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

const laneReturned = (lane: Lane, step: string): SessionEvent => ({
  kind: "lane-returned",
  lane,
  handback: { kind: "phase-done", position: { kind: "step", step }, summary: "架空のまとめ。" },
})

/** 両方のレーンが実装を済ませて受け入れに進み、T-b の実行が受け入れのまま終わった（止めた）依頼。 */
export const B_STOPPED_IN_ACCEPT: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_B, "impl-1"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

/** B_STOPPED_IN_ACCEPT で、T-b のエージェントが応答の止まりで error になった依頼。 */
export const B_STOPPED_IN_ACCEPT_STALLED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_B, "impl-1"),
  progressOf(LANE_B, "accept", "error", "stalled"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
]

/** T-b が送り出しまで進んで実行が終わり、メインの群で済んだ（済んだ）依頼。 */
export const B_MERGED: readonly SessionEvent[] = [
  ...BOTH_RUNNING,
  laneReturned(LANE_B, "impl-1"),
  laneReturned(LANE_B, "accept"),
  { kind: "background-tasks-changed", tasks: [workflowOf(LANE_A)] },
  { ...MAIN_PLAN, finishedInGroup: ["架空の並び順の調整"] },
]

/** 両方のレーンが止まり、メインがマージのフェーズで Bash を走らせている依頼。 */
export const ALL_SETTLED: readonly SessionEvent[] = [
  ...B_STOPPED,
  progressOf(LANE_A, "impl-1", "done"),
  { kind: "background-tasks-changed", tasks: [] },
  { ...MAIN_PLAN, current: 2, finishedInGroup: ["架空の索引の作り直し", "架空の並び順の調整"] },
  bashStarted("tu-main"),
]

/** T-b が済み、T-a は送り出しまで進んで実行が終わり（マージ待ち）、メインがそのマージの Bash を走らせている依頼。 */
export const A_AWAITING_MERGE: readonly SessionEvent[] = [
  ...B_MERGED,
  laneReturned(LANE_A, "impl-1"),
  laneReturned(LANE_A, "accept"),
  { kind: "background-tasks-changed", tasks: [] },
  bashStarted("tu-main"),
]
