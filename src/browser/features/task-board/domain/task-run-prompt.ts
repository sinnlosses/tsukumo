// 頼む口で頼めるタスクと、送る文面。

import {
  launchSkillOf,
  taskStartRequest,
} from "../../../../shared/recommendation/recommendation-order.ts"
import {
  hasTaskStatus,
  taskReadiness,
  type TaskEpic,
  type TaskSummaryItem,
  type TaskSummaryResult,
} from "../../../../shared/repository/task-summary.ts"
import { startableEpicTaskIdsOf } from "./task-epic.ts"

const HELD_NOTE = "このタスクは保留なので、着手の前に判断を聞いて。"

/** 却下を選んだドラフト1件。`reason` は1行の理由で、空なら文面に添えない。 */
export type DraftDrop = { readonly id: string; readonly reason: string }

/**
 * 頼みの種類。`start` は着手、`plan`・`drop` は1件のドラフトの計画と却下、
 * `sort` は複数のドラフトを1通で仕分ける。
 */
export type TaskRequest =
  | { readonly kind: "start" }
  | { readonly kind: "plan" }
  | { readonly kind: "drop" }
  | {
      readonly kind: "sort"
      readonly plans: readonly string[]
      readonly drops: readonly DraftDrop[]
    }

export type SingleTaskRequest = Exclude<TaskRequest, { readonly kind: "sort" }>

export type TaskRunTarget =
  | { readonly kind: "task"; readonly taskId: string; readonly request: SingleTaskRequest }
  | { readonly kind: "sort"; readonly request: Extract<TaskRequest, { readonly kind: "sort" }> }
  | { readonly kind: "epic"; readonly epic: TaskEpic }

/**
 * 頼めない理由。
 * - `unreadable`: 一覧が読めていない
 * - `vanished`: 対象が一覧に無い
 * - `started`・`finished`: 対象が着手済み・済みになった
 * - `changed`: 対象がそれ以外の頼めない状態になった（待ちが付いた・ドラフトでなくなったなど）
 */
export type TaskRunRefusal =
  | { readonly kind: "unreadable" }
  | {
      readonly kind: "vanished" | "started" | "finished" | "changed"
      readonly taskId: string
    }

/** いまの一覧で頼めるなら送る文面、頼めないなら理由。 */
export type TaskRunStanding =
  | { readonly kind: "requestable"; readonly prompt: string }
  | { readonly kind: "refused"; readonly refusal: TaskRunRefusal }

/** 着手できる `todo` と、待ちの無い保留。保留は文面が着手の前に判断を尋ねさせるので頼める。 */
export function isTaskRequestable(task: TaskSummaryItem): boolean {
  if (hasTaskStatus(task, "hold")) {
    return task.waitingFor.length === 0
  }
  return taskReadiness(task)?.kind === "ready"
}

/**
 * `target` をいまの一覧で頼めるか。着手は {@link isTaskRequestable}、計画・却下・仕分けは対象がドラフトのままなら頼める。
 * 仕分けは計画・却下の順で最初に外れた ID で断る。
 * 保留のタスクの着手の文面には、着手の前に判断を聞く旨を末尾に添える。
 * `launchSkill` は利用者が書いた起動スキル名で、着手のときだけ使う。
 * 先頭の `/` と前後の空白を畳み、空・使えない文字を含む値は未設定として固定の文面にする。
 */
export function taskRunStandingOf(
  target: TaskRunTarget,
  tasks: TaskSummaryResult,
  launchSkill = "",
): TaskRunStanding {
  if (tasks.kind !== "known") {
    return { kind: "refused", refusal: { kind: "unreadable" } }
  }
  if (target.kind === "epic") {
    return epicStandingOf(target.epic.id, tasks.items)
  }
  const byId = new Map(tasks.items.map((task) => [task.id, task]))
  if (target.kind === "sort") {
    const { plans, drops } = target.request
    const refused = [...plans, ...drops.map((drop) => drop.id)]
      .map((taskId) => taskCheckOf(taskId, byId, isDraft))
      .find((check) => check.kind === "refused")
    return refused ?? { kind: "requestable", prompt: sortPromptOf(plans, drops) }
  }
  const { taskId, request } = target
  const check = taskCheckOf(taskId, byId, request.kind === "start" ? isTaskRequestable : isDraft)
  return check.kind === "refused"
    ? check
    : { kind: "requestable", prompt: requestPromptOf(check.task, request, launchSkill) }
}

/** 断りの `taskId` はエピックの ID。 */
function epicStandingOf(epicId: string, items: readonly TaskSummaryItem[]): TaskRunStanding {
  if (!items.some((task) => task.epic?.id === epicId)) {
    return { kind: "refused", refusal: { kind: "vanished", taskId: epicId } }
  }
  if (startableEpicTaskIdsOf(items, epicId).length === 0) {
    return { kind: "refused", refusal: { kind: "changed", taskId: epicId } }
  }
  return { kind: "requestable", prompt: `/loop /next-task エピック ${epicId}` }
}

type TaskCheck =
  | { readonly kind: "accepted"; readonly task: TaskSummaryItem }
  | Extract<TaskRunStanding, { readonly kind: "refused" }>

function isDraft(task: TaskSummaryItem): boolean {
  return hasTaskStatus(task, "draft")
}

function taskCheckOf(
  taskId: string,
  byId: ReadonlyMap<string, TaskSummaryItem>,
  accepts: (task: TaskSummaryItem) => boolean,
): TaskCheck {
  const task = byId.get(taskId)
  if (task === undefined) {
    return { kind: "refused", refusal: { kind: "vanished", taskId } }
  }
  if (accepts(task)) {
    return { kind: "accepted", task }
  }
  if (hasTaskStatus(task, "doing")) {
    return { kind: "refused", refusal: { kind: "started", taskId } }
  }
  if (hasTaskStatus(task, "done")) {
    return { kind: "refused", refusal: { kind: "finished", taskId } }
  }
  return { kind: "refused", refusal: { kind: "changed", taskId } }
}

function requestPromptOf(
  task: TaskSummaryItem,
  request: SingleTaskRequest,
  launchSkill: string,
): string {
  switch (request.kind) {
    case "start": {
      const prompt = taskStartRequest(task.id, launchSkill)
      if (!hasTaskStatus(task, "hold")) {
        return prompt
      }
      return launchSkillOf(launchSkill) === "" ? `${prompt}${HELD_NOTE}` : `${prompt} ${HELD_NOTE}`
    }
    case "plan":
      return `ドラフト ${task.id} を計画して。## 完了条件 と ## やること を書いて、着手できる todo にする。`
    case "drop":
      return `ドラフト ${task.id} を却下して。理由を ## 結果 に書いて、dropped で閉じる。`
  }
}

function sortPromptOf(plans: readonly string[], drops: readonly DraftDrop[]): string {
  const parts = ["ドラフトを仕分けた"]
  if (plans.length > 0) {
    parts.push(`計画（承認済み）: ${plans.join(", ")}`)
  }
  if (drops.length > 0) {
    parts.push(`却下: ${drops.map(dropEntryOf).join(", ")}`)
  }
  return `/plan-tasks ${parts.join("。")}`
}

function dropEntryOf(drop: DraftDrop): string {
  const reason = drop.reason.trim()
  return reason === "" ? drop.id : `${drop.id}（${reason}）`
}
