// `report` のフェーズの閉じ方（`workPlanClosing`）が、同じ依頼のワークプランの残りのフェーズと合うかの判定。

import type { ReportTask } from "../../../../shared/report/report-task.ts"
import type { LaneStanding, WorkPlanClosing } from "../../../../shared/session/work-plan.ts"
import type { ReportDraft } from "../rules/draft.ts"
import {
  type ProcedureRejection,
  reportFinishedWithStoppedLaneRejectionText,
  REPORT_FINISHED_BUT_STOPPED_REJECTION_TEXT,
  REPORT_MISSING_WORK_PLAN_CLOSING_REJECTION_TEXT,
} from "../rules/procedure-rejection.ts"

/**
 * フェーズの閉じ方の判定。合わなければ、当てはまった条の名前と差し戻しの文面。
 * `closed-over-remaining` は残りのフェーズを飛ばした印で閉じて通すが、記録には条の名前を数える。
 * `derived` は、欄が無かった `report` の閉じ方を `task` と残りのフェーズの数から導いた値（書き手の値があった・導けなかったときは `none`）。
 */
export type ClosingFit =
  | { readonly kind: "fit"; readonly derived: WorkPlanClosing }
  | {
      readonly kind: "closed-over-remaining"
      readonly reason: "unfinished-phases"
      readonly derived: WorkPlanClosing
    }
  | {
      readonly kind: "unfit"
      readonly reason: ProcedureRejection
      readonly text: string
    }

/** 同じ依頼にワークプランがあるときの、フェーズの閉じ方だけで見た判定。`remaining` は済んでいないフェーズの数（全部済みなら 0）。 */
export function judgeWorkPlanClosing(
  report: Pick<ReportDraft, "task" | "workPlanClosing">,
  remaining: number,
  lanes: readonly LaneStanding[] = [],
): ClosingFit {
  const written = report.workPlanClosing
  const closing = written === "none" ? derivedClosing(report.task, remaining) : written
  if (closing === "none") {
    return {
      kind: "unfit",
      reason: "missing-work-plan-closing",
      text: REPORT_MISSING_WORK_PLAN_CLOSING_REJECTION_TEXT,
    }
  }
  const stoppedLanes = lanes.filter((lane) => lane.status === "stopped")
  if (closing === "finished" && stoppedLanes.length > 0) {
    return {
      kind: "unfit",
      reason: "finished-with-stopped-lane",
      text: reportFinishedWithStoppedLaneRejectionText(stoppedLanes.map((lane) => lane.taskId)),
    }
  }
  const derived = written === "none" ? closing : "none"
  if (closing === "stopped" && remaining > 0 && isFinished(report.task)) {
    return {
      kind: "unfit",
      reason: "finished-but-stopped",
      text: REPORT_FINISHED_BUT_STOPPED_REJECTION_TEXT,
    }
  }
  if (closing === "finished" && remaining >= 2) {
    return { kind: "closed-over-remaining", reason: "unfinished-phases", derived }
  }
  return { kind: "fit", derived }
}

/** 作業を終えた（`task.outcome` が `finished`）`report` か。 */
export function isFinished(task: ReportTask): boolean {
  return task.kind === "task" && task.outcome === "finished"
}

/**
 * 欄の無い `report` の閉じ方。`task.outcome` があればそれで決め、無ければ残りが2つ以上のときだけ `stopped`。
 * 最後のフェーズにいて `task` も無いときは決められない。
 */
function derivedClosing(task: ReportTask, remaining: number): WorkPlanClosing {
  if (task.kind === "task") {
    return task.outcome === "finished" ? "finished" : "stopped"
  }
  return remaining >= 2 ? "stopped" : "none"
}
