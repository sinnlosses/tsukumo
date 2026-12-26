// `report` の記録の外から導いて、最終レポートに描く数（フェーズごとの所要時間と、検証1項目ごとの回数・所要時間）。

import { takeWhile } from "remeda"

import type { ReportCheckRun } from "../report/report-check-view.ts"
import { type PhaseTimeRow, phaseDurations } from "./phase-duration.ts"
import type { SessionRecord } from "./session-record.ts"
import { bashCommandOf, toolDuration, type ToolRecord } from "./tool-record.ts"
import {
  advanceWorkPlanTrail,
  EMPTY_WORK_PLAN_TRAIL,
  type WorkPlanTrail,
} from "./work-plan-trail.ts"

type ReportRecord = Extract<SessionRecord, { readonly kind: "report" }>

/** `checkRuns` は `report` の `checks` と同じ添字。 */
export type ReportTiming = {
  readonly phaseTimes: readonly PhaseTimeRow[]
  readonly checkRuns: readonly ReportCheckRun[]
}

/** 同じやり取り（最後の `request` より後）で打った Bash の、コマンドの字ごとの最後の記録と回数。 */
export type BashTally = ReadonlyMap<string, { readonly last: ToolRecord; readonly runs: number }>

export const EMPTY_BASH_TALLY: BashTally = new Map()

/** `record` を1件なぞったあとの集計。`request` で空に戻り、Bash のほかの記録では同じ参照を返す。 */
export function advanceBashTally(tally: BashTally, record: SessionRecord): BashTally {
  if (record.kind === "request") {
    return EMPTY_BASH_TALLY
  }
  if (record.kind !== "tool" || record.name !== "Bash") {
    return tally
  }
  const command = bashCommandOf(record.input)
  return new Map([...tally, [command, { last: record, runs: (tally.get(command)?.runs ?? 0) + 1 }]])
}

/** `trail` と `tally` は、`report` の記録の直前までをなぞった値。 */
export function reportTimingFrom(
  report: ReportRecord,
  trail: WorkPlanTrail,
  tally: BashTally,
): ReportTiming {
  return {
    phaseTimes: phaseDurations(trail, report.time, report.workPlanClosing),
    checkRuns: report.checks.map(({ command }) => checkRunOf(tally, command)),
  }
}

/** 記録の並びから導く。`report` は `records` の中の1件で、それより前の記録だけを読む。 */
export function reportTimingOf(
  records: readonly SessionRecord[],
  report: ReportRecord,
): ReportTiming {
  const before = takeWhile(records, (record) => record !== report)
  return reportTimingFrom(
    report,
    before.reduce<WorkPlanTrail>(advanceWorkPlanTrail, EMPTY_WORK_PLAN_TRAIL),
    before.reduce<BashTally>(advanceBashTally, EMPTY_BASH_TALLY),
  )
}

function checkRunOf(tally: BashTally, command: string): ReportCheckRun {
  const found = command.trim() === "" ? undefined : tally.get(command)
  return found === undefined
    ? { runs: 0, duration: { kind: "unknown" } }
    : { runs: found.runs, duration: toolDuration(found.last) }
}
