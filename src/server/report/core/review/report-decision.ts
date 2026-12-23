// `report` の差し戻しの判定。状態と下書きを受けて、新しい状態と判定の結果を返す。
// 条は `checks` の並び順に見て、差し戻しが出たところで止める。
// 条ごとの段（`modes`）が `reject` の条は枠を使って差し戻し（使い切っていれば `pass-by-cap` の札を置いて通す）、`count` の条は枠を使わず預けて通す。

import { unique } from "remeda"

import type { WorkPlanClosing, WorkPlanStanding } from "../../../../shared/session/work-plan.ts"
import type { ReportDraft } from "../rules/draft.ts"
import {
  REPORT_FINISHED_WITH_NG_REJECTION_TEXT,
  REPORT_NOTHING_NEW_REJECTION_TEXT,
  REPORT_RESEND_REJECTION_TEXT,
  REPORT_UNANSWERED_WORK_PLAN_REJECTION_TEXT,
  reportBackgroundRunningRejectionText,
  reportLaneRunningRejectionText,
} from "../rules/procedure-rejection.ts"
import type { ReportRejectionModes, ReportRejectionReason } from "../rules/rejection-mode.ts"
import { reportRejectionText, reportViolations } from "../rules/report-violation.ts"
import { markRejected, notePassedByCap, type ReportReviewState } from "./report-review-state.ts"
import type { ReportNews, ReportVerdict } from "./report-review-type.ts"
import { isSameReport } from "./same-report.ts"
import type { TurnRejection } from "./turn-rejection.ts"
import { type ClosingFit, isFinished, judgeWorkPlanClosing } from "./work-plan-closing-fit.ts"

/** 判定が状態の外から読むもの。 */
export type ReportDecisionPorts = {
  readonly workPlanStanding: () => WorkPlanStanding
  readonly news: ReportNews
  readonly modes: ReportRejectionModes
}

/** 判定の結果。`counted` は通したときに記録へ残す段 `count` の条、`plainWordSpellings` は記録に残す理由に `plain-word` が入るときの表の綴り。 */
export type ReportDecision = {
  readonly state: ReportReviewState
  readonly verdict: ReportVerdict
  readonly counted: readonly ReportRejectionReason[]
  readonly plainWordSpellings: readonly string[]
  readonly derivedClosing: WorkPlanClosing
}

/** 1つの条を見たあとの途中の判定。`verdict` が `rejected` なら後ろの条は見ない。 */
type Judging = ReportDecision
type Check = (judging: Judging) => Judging

export function decideReport(
  ports: ReportDecisionPorts,
  state: ReportReviewState,
  report: ReportDraft,
): ReportDecision {
  const { news, modes } = ports

  /** 当てはまった条を段で振り分ける。 */
  const settle = (
    judging: Judging,
    rejection: TurnRejection,
    reason: ReportRejectionReason,
    text: string,
  ): Judging => {
    if (modes[reason] === "count") {
      return { ...judging, counted: [...judging.counted, reason] }
    }
    if (judging.state.rejectedInTurn.has(rejection)) {
      return { ...judging, state: notePassedByCap(judging.state, [reason]) }
    }
    return {
      ...judging,
      state: markRejected(judging.state, rejection),
      verdict: { kind: "rejected", text, reasons: [reason] },
    }
  }

  const resend: Check = (judging) =>
    judging.state.drawn.some((previous) => isSameReport(previous, report))
      ? settle(judging, "resend", "resend", REPORT_RESEND_REJECTION_TEXT)
      : judging

  const nothingNew: Check = (judging) =>
    news.hasNews()
      ? judging
      : settle(judging, "nothing-new", "nothing-new", REPORT_NOTHING_NEW_REJECTION_TEXT)

  // ワークプランの立ち位置は、前の条で差し戻さなかったときに1回だけ読んで3つの条で分ける。
  const workPlan: Check = (judging) => {
    const standing = ports.workPlanStanding()

    const unanswered: Check = (current) =>
      standing.kind === "rejected"
        ? settle(
            current,
            "unanswered-work-plan",
            "unanswered-work-plan",
            REPORT_UNANSWERED_WORK_PLAN_REJECTION_TEXT,
          )
        : current

    const laneRunning: Check = (current) => {
      const runningLanes =
        standing.kind === "planned" && !current.state.asideTurn.aside
          ? (standing.lanes ?? []).filter((lane) => lane.status === "running")
          : []
      return runningLanes.length > 0
        ? settle(
            current,
            "lane-running",
            "lane-running",
            reportLaneRunningRejectionText(runningLanes.map((lane) => lane.taskId)),
          )
        : current
    }

    const closingFit: Check = (current) => {
      const closing: ClosingFit =
        standing.kind === "planned" && !current.state.asideTurn.aside
          ? judgeWorkPlanClosing(report, standing.remaining, standing.lanes)
          : { kind: "fit", derived: "none" }
      if (closing.kind === "unfit") {
        return settle(current, "closing", closing.reason, closing.text)
      }
      const overRemaining = closing.kind === "closed-over-remaining" ? [closing.reason] : []
      const missing: readonly ReportRejectionReason[] =
        closing.derived === "none" ? [] : ["missing-work-plan-closing"]
      return {
        ...current,
        counted: [...current.counted, ...overRemaining, ...missing],
        derivedClosing: closing.derived === "none" ? current.derivedClosing : closing.derived,
      }
    }

    return inOrder(judging, [unanswered, laneRunning, closingFit])
  }

  const finishedWithNg: Check = (judging) =>
    isFinished(report.task) && report.checks.some((check) => check.status === "ng")
      ? settle(
          judging,
          "finished-with-ng",
          "finished-with-ng",
          REPORT_FINISHED_WITH_NG_REJECTION_TEXT,
        )
      : judging

  const backgroundRunning: Check = (judging) => {
    const shells = news.backgroundTasks().filter((task) => task.kind === "shell")
    return shells.length > 0 && !judging.state.asideTurn.aside
      ? settle(
          judging,
          "background-running",
          "background-running",
          reportBackgroundRunningRejectionText(shells),
        )
      : judging
  }

  const violation: Check = (judging) => {
    const violations = reportViolations(report)
    const found: Judging = {
      ...judging,
      counted: [
        ...judging.counted,
        ...new Set(
          violations.filter((each) => modes[each.kind] === "count").map((each) => each.kind),
        ),
      ],
      plainWordSpellings: violations.flatMap((each) =>
        each.kind === "plain-word" ? each.spellings : [],
      ),
    }
    const rejecting = violations.filter((each) => modes[each.kind] === "reject")
    if (rejecting.length === 0) {
      return found
    }
    const reasons = unique(rejecting.map((each) => each.kind))
    if (found.state.rejectedInTurn.has("violation")) {
      return { ...found, state: notePassedByCap(found.state, reasons) }
    }
    return {
      ...found,
      state: markRejected(found.state, "violation"),
      verdict: { kind: "rejected", text: reportRejectionText(rejecting), reasons },
    }
  }

  const judged = inOrder(
    {
      state,
      verdict: { kind: "accepted" },
      counted: [],
      plainWordSpellings: [],
      derivedClosing: "none",
    },
    [resend, nothingNew, workPlan, finishedWithNg, backgroundRunning, violation],
  )
  const recordedReasons: readonly string[] =
    judged.verdict.kind === "rejected" ? judged.verdict.reasons : judged.counted
  return {
    ...judged,
    plainWordSpellings: recordedReasons.includes("plain-word") ? judged.plainWordSpellings : [],
    derivedClosing: judged.verdict.kind === "rejected" ? "none" : judged.derivedClosing,
  }
}

/** `judge` を通らない組み直しの閉じ方を、判定と同じ入力から導く。 */
export function derivedClosingWithoutJudge(
  workPlanStanding: () => WorkPlanStanding,
  state: ReportReviewState,
  report: Pick<ReportDraft, "task" | "workPlanClosing">,
): WorkPlanClosing {
  const standing = workPlanStanding()
  if (standing.kind !== "planned" || state.asideTurn.aside) {
    return "none"
  }
  const closing = judgeWorkPlanClosing(report, standing.remaining, standing.lanes)
  return closing.kind === "unfit" ? "none" : closing.derived
}

function inOrder(judging: Judging, checks: readonly Check[]): Judging {
  return checks.reduce(
    (current, check) => (current.verdict.kind === "rejected" ? current : check(current)),
    judging,
  )
}
