// セッションの状態（`SessionState`）のうち、ワークフロースクリプトの欄。
// 型とフィールドの doc コメントが契約の配置先。

import type { LaneTaskId } from "./lane.ts"
import type { WorkflowRun } from "./workflow-run.ts"
import type { WorkflowProgress, WorkflowStep } from "./workflow-step.ts"

/** レーンの席。番号は 1 からで、レーンが決着するまで変わらない。決着したレーンの番号は次のレーンが引き継ぐ。 */
export type LaneSeat = { readonly taskId: LaneTaskId; readonly seat: number }

export type SessionWorkflowFields = {
  /**
   * `backgroundTasks` のうちワークフロースクリプトごとの、いちばん新しく始まった手順（1本につき高々1件）。
   * 源は `workflow-step-started` のうち `agentId` が {@link workflowProgress} の agent にあるものだけで、差し替え方は `withWorkflowStep`。
   * 終わりは `workflow-step-finished`（`finishWorkflowStep`）と、`workflow-progress` で agent が done・error になったとき（`finishStepsOfEndedAgents`）に付き、終わった手順も残る。
   * `background-tasks-changed` で顔ぶれから外れた分を落とし、`session-ended` で空にする。
   */
  readonly workflowSteps: readonly WorkflowStep[]
  /**
   * `backgroundTasks` のうちワークフロースクリプトごとの、フェーズと agent の写し（1本につき高々1件）。
   * 源は `workflow-progress` で、差し替え方は `withWorkflowProgress`。
   * `background-tasks-changed` で顔ぶれから外れた分を落とし、`session-ended` で空にする。
   */
  readonly workflowProgress: readonly WorkflowProgress[]
  /**
   * ワークフロースクリプトごとの図の材料（エージェントのインスタンスごとの写しと直近の手順）。{@link workflowSteps}・{@link workflowProgress} とは別の格納先で、ピルの一文は読まない。
   * 源は `workflow-progress`（顔ぶれにあるものだけ。`withWorkflowRunProgress`）と `workflow-step-started`・`workflow-step-finished`・`lane-speech`。
   * レーンの声（`latestSpeech`）は、今のレーン（`currentLaneWorkPlans`）の `run` で引く。会話を消したあとの写しには、もう無いレーンの声が残る。
   * `background-tasks-changed` で顔ぶれから外れても捨てずに終わった印（`ended`）を付け、`request` で終わった印のものだけを捨て、`session-ended` で空にする。
   */
  readonly workflowRuns: readonly WorkflowRun[]
  /**
   * レーンのタスクごとの席の番号。源は `lane-started`（`seatStartedLane`）。
   * 決着したレーンの分も残し、番号が空いているかは決着していないレーン（`seatedLanesOf`）で判定する。
   */
  readonly laneSeats: readonly LaneSeat[]
}
