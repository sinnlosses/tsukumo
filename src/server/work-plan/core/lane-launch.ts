// isolated の `Workflow` の起動（レーンを1つ走らせる起動）の入力を読む。

import { isPlainObject } from "remeda"

import { type LaneTaskId, parseLaneTaskId } from "../../../shared/session/lane.ts"
import { parseWorkPlan, type WorkPlan } from "../../../shared/session/work-plan.ts"

/** isolated の起動から読んだ、レーンのタスクと、レーンのワークプランの元（`args.workPlan`）。 */
export type IsolatedLaunch = { readonly taskId: LaneTaskId; readonly plan: WorkPlan }

/**
 * `Workflow` の起動の入力を isolated の起動として読む。
 * `args.isolated` が true で、`args.taskId` が空でない文字列、`args.workPlan` が `work_plan` と同じ検査（`parseWorkPlan`）を通るときだけ返す。
 */
export function isolatedLaunchOf(toolInput: unknown): IsolatedLaunch | undefined {
  const args = isolatedArgsOf(toolInput)
  if (args === undefined) {
    return undefined
  }
  const taskId = parseLaneTaskId(args.taskId)
  const plan = parseWorkPlan(args.workPlan)
  return taskId === undefined || plan === undefined ? undefined : { taskId, plan }
}

/** `Workflow` の起動の入力の `args`。`args.isolated` が true でなければ undefined。 */
export function isolatedArgsOf(toolInput: unknown): Record<string, unknown> | undefined {
  const args = isPlainObject(toolInput) ? toolInput.args : undefined
  return isPlainObject(args) && args.isolated === true ? args : undefined
}
