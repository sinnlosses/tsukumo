// レーンのテストが共有する、レーンとレーンのワークプランの作り手。値はどれも架空。

import { type Lane, type LaneTaskId, parseLaneTaskId } from "../../src/shared/session/lane.ts"
import type { WorkPlan } from "../../src/shared/session/work-plan.ts"
import { checkedTaskId } from "./task-id.ts"

/** レーンのタスクの ID として通る文字列を検査済みの型にする。通らない文字列を渡したテストの書き間違いは throw で落とす。 */
export function checkedLaneTaskId(value: string): LaneTaskId {
  const taskId = parseLaneTaskId(value)
  if (taskId === undefined) {
    throw new Error(`レーンのタスクの ID として通らない: ${value}`)
  }
  return taskId
}

export function laneOf(taskId: string, run: string): Lane {
  return { taskId: checkedLaneTaskId(taskId), run: checkedTaskId(run) }
}

/** isolated の起動の `args.workPlan` を読んだ形のレーンの並び。範囲は実装と受け入れで、送り出しは範囲の後ろ。 */
export const LANE_PLAN = {
  phases: ["架空の計画", "架空の実装", "架空の受け入れ", "架空の送り出し"],
  phaseIds: ["plan", "impl-1", "accept", "ship"],
  current: 0,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "range", first: 1, count: 2 },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
} satisfies WorkPlan
