// 仕事のセッションの会話の画面がいまどの局面にあるか（`ConversationMoment`）と、そこから決まるやり取りの結果（`TurnResult`）と部屋の状態の語（`RoomStatus`）。
// セッションの状態から導くだけで、別の状態は持たない。

import { NO_REPORT_TASK, type ReportTask } from "../report/report-task.ts"
import { isBlankText } from "../utils/blank-text.ts"
import type { LaneTaskId } from "./lane.ts"
import type { SessionRecord } from "./session-record.ts"
import type { SessionState } from "./session-state.ts"
import { workPlanOf } from "./work-plan-fold.ts"
import { shiftedPhaseOf } from "./work-plan-shift.ts"
import type { LatestWorkPlan, WorkPlan } from "./work-plan.ts"

/** 駆動を起こし直すコマンドを断るべきか。ターンが進行中か、委譲先（`backgroundTasks`）が動いている間は断る。 */
export function restartRefused(state: SessionState): boolean {
  return state.turn.kind === "running" || state.backgroundTasks.length > 0
}

/**
 * 局面。中身は始め方の一覧（`greet`）・働くあいだのカード（`work` / `ask`）・レポート（`deliver` / `stumble`）の3つ。
 * `ask` は `work` のうち答え待ちがあるもの、`stumble` は `deliver` のうち失敗かセッションの終わりで閉じたもの。
 */
export type ConversationMoment = "greet" | "work" | "ask" | "deliver" | "stumble"

export function conversationMoment(state: SessionState): ConversationMoment {
  if (!isExchangeClosed(state)) {
    return state.pending.length > 0 ? "ask" : "work"
  }
  if (!hasExchange(state)) {
    return "greet"
  }
  const failed = state.turn.kind === "finished" && state.turn.ending.kind === "failed"
  return failed || state.endedReason !== undefined ? "stumble" : "deliver"
}

/**
 * いちばん新しいやり取りが閉じているか。
 * ターンが `running` でなく、バックグラウンドタスクも残っていないときだけ true。
 * どちらかが残っているあいだは、次の合図で続きのターンが始まり、いま最後の `report` が中間レポートへ回るかもしれない。
 */
export function isExchangeClosed(state: SessionState): boolean {
  return !restartRefused(state)
}

/**
 * やり取りがどう終わったか。
 * `working` と `awaiting-answer` の一部（答え待ちの列があるもの）は、まだ閉じていないいちばん新しいやり取りだけがなる。
 * `stopped` は最後の本文の `task.outcome` が `stopped`（止めた。答えは待っていない）、`no-report` は閉じたのに本文が1つも無いやり取り。
 */
export type TurnResult = "done" | "awaiting-answer" | "stopped" | "failed" | "working" | "no-report"

/** 局面 `moment` でのいちばん新しいやり取りの結果。閉じていれば `closed`（{@link closedTurnResultOf}）。 */
export function turnResultAt(moment: ConversationMoment, closed: TurnResult): TurnResult {
  switch (moment) {
    case "work":
      return "working"
    case "ask":
      return "awaiting-answer"
    case "greet":
    case "deliver":
    case "stumble":
      return closed
  }
}

/** 閉じたやり取りの結果。`lastBodyTask` は最後の本文の `task` で、本文が1つも無ければ `no-body`。 */
export function closedTurnResultOf({
  failed,
  lastBodyTask,
}: {
  readonly failed: boolean
  readonly lastBodyTask: ReportTask | "no-body"
}): TurnResult {
  if (failed) {
    return "failed"
  }
  if (lastBodyTask === "no-body") {
    return "no-report"
  }
  if (lastBodyTask.kind === "none") {
    return "done"
  }
  switch (lastBodyTask.outcome) {
    case "finished":
      return "done"
    case "awaiting-answer":
      return "awaiting-answer"
    case "stopped":
      return "stopped"
  }
}

/**
 * いちばん新しいやり取りの結果。やり取りが無ければ `no-report`。
 * 画面の本文の組み立てを通さず、最後の依頼より後ろの記録（依頼が無ければ全部）から導く。
 */
export function newestTurnResultOf(state: SessionState): TurnResult {
  const requestIndex = state.records.findLastIndex((record) => record.kind === "request")
  const records = state.records.slice(requestIndex + 1)
  const { lastReportOrShift, hasDetail, failed } = newestTurnBodiesOf(records)
  const exists =
    requestIndex >= 0 ||
    lastReportOrShift !== "no-body" ||
    records.some(countsAsExchange) ||
    !isBlankText(state.partialUtterance)
  if (!exists) {
    return "no-report"
  }
  // `report` もフェーズのまとめも無いやり取りは、ツールの外の本文を、書きかけが無くなってから本文に数える。
  const utteranceShown = hasDetail && state.partialUtterance === ""
  return turnResultAt(
    conversationMoment(state),
    closedTurnResultOf({
      failed,
      lastBodyTask:
        lastReportOrShift === "no-body" && utteranceShown ? NO_REPORT_TASK : lastReportOrShift,
    }),
  )
}

/** 答え待ちか自動判定の拒否があり、答える相手がいるか。状態の語の入力 `pendingActive` はこれ。 */
export function hasInquiry(state: Pick<SessionState, "pending" | "permissionDenials">): boolean {
  return state.pending[0] !== undefined || state.permissionDenials[0] !== undefined
}

/**
 * 状態の語。上の条件が先。答え待ち → 作業中 → 失敗 → 完了・止めた → なし。
 * お伺いの無い答え待ち（問いを返して閉じたやり取り）とレポートの無いやり取りは `none`。
 */
export function roomStatusOf(input: {
  readonly pendingActive: boolean
  readonly newestResult: TurnResult
}): RoomStatus {
  if (input.pendingActive) {
    return "awaiting-answer"
  }
  switch (input.newestResult) {
    case "working":
    case "failed":
    case "done":
    case "stopped":
      return input.newestResult
    case "awaiting-answer":
    case "no-report":
      return "none"
  }
}

/** セッションの状態から直に導く状態の語。 */
export function sessionStatusOf(state: SessionState): RoomStatus {
  return roomStatusOf({
    pendingActive: hasInquiry(state),
    newestResult: newestTurnResultOf(state),
  })
}

/** 部屋の状態の語。判定は {@link roomStatusOf}。`none` は印を出さない。 */
export type RoomStatus = "awaiting-answer" | "working" | "failed" | "done" | "stopped" | "none"

/**
 * やり取り1件の記録から、結果を決める材料を拾う。
 * `lastReportOrShift` は最後の `report` かフェーズのまとめ（メインとレーン）の `task`、`hasDetail` はツールの外の空白でない本文の有無。
 */
function newestTurnBodiesOf(records: readonly SessionRecord[]): {
  readonly lastReportOrShift: ReportTask | "no-body"
  readonly hasDetail: boolean
  readonly failed: boolean
} {
  let lastReportOrShift: ReportTask | "no-body" = "no-body"
  let hasDetail = false
  let failed = false
  let plan: LatestWorkPlan = { kind: "none" }
  let lanePlans = new Map<LaneTaskId, LatestWorkPlan>()
  for (const record of records) {
    if (record.kind === "report") {
      lastReportOrShift = record.task
    } else if (record.kind === "work-plan") {
      lastReportOrShift = shifts(plan, record) ? NO_REPORT_TASK : lastReportOrShift
      plan = workPlanOf(record)
    } else if (record.kind === "lane-work-plan") {
      const previous = lanePlans.get(record.lane.taskId) ?? { kind: "none" }
      lastReportOrShift = shifts(previous, record) ? NO_REPORT_TASK : lastReportOrShift
      lanePlans.set(record.lane.taskId, workPlanOf(record))
    } else if (record.kind === "lanes-carried") {
      lanePlans = new Map(record.lanes.map((held) => [held.lane.taskId, workPlanOf(held.plan)]))
    } else if (record.kind === "detail") {
      hasDetail ||= !isBlankText(record.markdown)
    } else if (record.kind === "turn-failure" || record.kind === "turn-interrupted") {
      failed = record.kind === "turn-failure"
    }
  }
  return { lastReportOrShift, hasDetail, failed }
}

function shifts(previous: LatestWorkPlan, next: WorkPlan): boolean {
  return shiftedPhaseOf(previous, next).kind === "finished"
}

/**
 * やり取りが1件でもあるか。依頼が無くても、メインビューに出るものがあれば数える
 * （セッションの途中から追い始めたときは、最初の依頼より前の記録だけがある）。
 * 表示の導出を呼ばず、記録の種類と書きかけの本文だけで数える。`work-plan`・`lane-work-plan` は数えない。
 */
function hasExchange(state: SessionState): boolean {
  return state.records.some(countsAsExchange) || !isBlankText(state.partialUtterance)
}

function countsAsExchange(record: SessionRecord): boolean {
  switch (record.kind) {
    case "request":
    case "aside":
    case "report":
    case "detail":
    case "question":
    case "turn-failure":
    case "turn-interrupted":
    case "tool":
      return true
    case "speech":
      return record.answersAside
    case "work-plan":
    case "lane-work-plan":
    case "lanes-carried":
    case "reaction":
    case "compact-boundary":
    case "conversation-renewed":
      return false
  }
}
