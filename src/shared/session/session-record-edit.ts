// セッションの記録（`SessionRecord`）を登録する・整える関数。

import { isDeepEqual } from "remeda"

import type { ReportChangeSummary } from "../report/report-change-summary.ts"
import type { ReportVerification } from "../report/report-verification.ts"
import { isBlankText } from "../utils/blank-text.ts"
import type { SessionEvent } from "./session-event.ts"
import { MAX_SESSION_STATE_TURNS, type SessionRecord } from "./session-record.ts"
import type { SessionState } from "./session-state.ts"
import { splitIntoTurns } from "./turn.ts"
import { currentWorkPlan, nextWorkPlan, type WorkPlanEvent } from "./work-plan-fold.ts"

/**
 * 委譲の返却・`report`・ワークフロースクリプトの写し1件で登録する記録。記録から畳んだ今のワークプランを {@link nextWorkPlan} で畳み、変わったときだけそのワークプランを届いた時刻で1件登録する。
 */
export function workPlanRecords(
  records: readonly SessionRecord[],
  event: Extract<
    WorkPlanEvent,
    { readonly kind: "delegate-returned" | "report" | "workflow-progress" }
  >,
  at: number,
): readonly SessionRecord[] {
  const current = currentWorkPlan(records)
  const next = nextWorkPlan(current, event)
  return next.kind === "none" || isDeepEqual(next, current)
    ? []
    : [{ ...next, kind: "work-plan", time: { kind: "stamped", at } }]
}

/**
 * `work-plan` のイベント1件で登録する記録。ワークプランは {@link nextWorkPlan} で畳んだものを持たせる。
 * 呼び出しのままの `current` を持たせると、範囲を初めて宣言した呼び出しで帯が進めた範囲の先頭のフェーズが、
 * 記録から求める所要では一度も今のフェーズにならず不明になる。
 */
export function workPlanRecordOf(
  records: readonly SessionRecord[],
  event: Extract<WorkPlanEvent, { readonly kind: "work-plan" }>,
  at: number,
): SessionRecord {
  const next = nextWorkPlan(currentWorkPlan(records), event)
  return {
    kind: "work-plan",
    estimate: event.estimate,
    phases: event.phases,
    phaseIds: event.phaseIds,
    current: next.kind === "planned" ? next.current : event.current,
    finishedInGroup: event.finishedInGroup,
    phaseSummary: event.phaseSummary,
    delegatedRange: event.delegatedRange,
    skippedPhases: event.skippedPhases,
    awaitingSummary: event.awaitingSummary,
    time: { kind: "stamped", at },
  }
}

/** 書きかけの本文を確定した記録に移す。空のときは何もしない（空の本文を登録しない）。 */
export function settleUtterance(state: SessionState): SessionState {
  if (isBlankText(state.partialUtterance)) {
    return { ...state, partialUtterance: "" }
  }

  return {
    ...state,
    records: [...state.records, { kind: "detail", markdown: state.partialUtterance }],
    partialUtterance: "",
  }
}

/** 同じ `toolUseId` の `report` の記録の変更のラベルを数に差し替える。記録の集計期間に無ければ姿を変えない。 */
export function withReportChangeSummary(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "report-change-summary" }>,
): SessionState {
  if (!state.records.some((record) => isReportOf(record, event.toolUseId))) {
    return state
  }
  const changeSummary = {
    kind: "counted",
    changed: event.changed,
    files: event.files,
    added: event.added,
    removed: event.removed,
    mixed: event.mixed,
  } as const satisfies ReportChangeSummary
  return {
    ...state,
    records: state.records.map((record) =>
      isReportOf(record, event.toolUseId) ? { ...record, changeSummary } : record,
    ),
  }
}

/** 同じ `toolUseId` の `report` の記録の検証を届いたフェーズに差し替える。記録の集計期間に無ければ姿を変えない。 */
export function withReportVerification(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "report-verification" }>,
): SessionState {
  if (!state.records.some((record) => isReportOf(record, event.toolUseId))) {
    return state
  }
  const verification = {
    kind: "checked",
    stages: event.stages,
  } as const satisfies ReportVerification
  return {
    ...state,
    records: state.records.map((record) =>
      isReportOf(record, event.toolUseId) ? { ...record, verification } : record,
    ),
  }
}

/** 同じ `toolUseId` の `report` の記録に、届いたレポートの時点の地図を入れる。記録の集計期間に無ければ姿を変えない。 */
export function withReportMap(
  state: SessionState,
  event: Extract<SessionEvent, { readonly kind: "report-map" }>,
): SessionState {
  if (!state.records.some((record) => isReportOf(record, event.toolUseId))) {
    return state
  }
  return {
    ...state,
    records: state.records.map((record) =>
      isReportOf(record, event.toolUseId) ? { ...record, map: event.map } : record,
    ),
  }
}

/**
 * 直近何ターンぶんだけを残す。ターンの境目は `request`（{@link splitIntoTurns}）なので、古いターンから数えて集計期間の外に出たものをまとめて落とす。
 * 集計期間の広さは `chatMode` で選ぶ（{@link MAX_SESSION_STATE_TURNS}）。
 * 依頼より前の記録はターンに数えず、集計期間を超えて古いターンを落とすときに一緒に落とす。
 * `dropped` は今回落とした、依頼で始まるターンの数（依頼より前の記録は数えない）。
 */
export function trimToRecentTurns(
  records: readonly SessionRecord[],
  chatMode: boolean,
): { readonly records: readonly SessionRecord[]; readonly dropped: number } {
  const limit = chatMode ? MAX_SESSION_STATE_TURNS.chat : MAX_SESSION_STATE_TURNS.work
  const turns = splitIntoTurns(records).flatMap((turn) =>
    turn.kind === "pre-request" ? [] : [turn],
  )
  if (turns.length <= limit) {
    return { records, dropped: 0 }
  }

  return {
    records: turns.slice(-limit).flatMap((turn) => [turn.request, ...turn.records]),
    dropped: turns.length - limit,
  }
}

function isReportOf(
  record: SessionRecord,
  toolUseId: string,
): record is Extract<SessionRecord, { readonly kind: "report" }> {
  return record.kind === "report" && record.toolUseId === toolUseId
}
