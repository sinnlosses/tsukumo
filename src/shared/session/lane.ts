// レーン（1つの会話の中で並行に進めるタスクと、そのワークフロースクリプトの実行の組）の型。

import type { TaskId } from "../session-driver/task-id.ts"

/**
 * レーンのタスクの ID（tw のタスク ID）。SDK の `task_id`（{@link TaskId}）と混ぜない。
 * 作れるのは {@link parseLaneTaskId} を通した文字列だけ。
 */
export type LaneTaskId = string & { readonly __brand: "LaneTaskId" }

/** レーン。`taskId` は isolated の `Workflow` の起動の `args.taskId`、`run` はその実行の `task_started` の `task_id`。 */
export type Lane = { readonly taskId: LaneTaskId; readonly run: TaskId }

/** レーンのタスクの ID なら検査済みの型にして返す。文字列でない値・空の文字列は undefined。 */
export function parseLaneTaskId(value: unknown): LaneTaskId | undefined {
  return typeof value === "string" && isLaneTaskId(value) ? value : undefined
}

function isLaneTaskId(value: string): value is LaneTaskId {
  return value.length > 0
}
