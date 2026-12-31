// 保存した最終レポートを、セッションごとに1件へまとめた索引。結論の文は持たない。

import { groupBy, unique } from "remeda"

import type { ArchivedReportRow, ReportArchiveId } from "./report-archive.ts"
import type { SessionId } from "./session-id.ts"

export type SessionReportSummary = {
  readonly sessionId: SessionId
  /** SDK の一覧（パックとモードで絞る前）にあるか。 */
  readonly standing: "listed" | "unlisted"
  /** 最後に保存した時刻（エポックミリ秒）。 */
  readonly lastSavedAt: number
  /** 重なりを除いたタスクの番号。新しいレポートの分が先頭。 */
  readonly taskIds: readonly [string, ...string[]]
  readonly lastTaskName: string
  readonly lastReportId: ReportArchiveId
  readonly reportCount: number
}

/** 最後に保存した時刻の新しい順の索引。`unreadable` は保存先を読めないか、セッションが無いとき。 */
export type SessionReportListing =
  | { readonly kind: "listed"; readonly reports: readonly SessionReportSummary[] }
  | { readonly kind: "unreadable" }

/** `project` のレポートだけを、セッションごとに1件へまとめる。 */
export function sessionReportIndex(
  rows: readonly ArchivedReportRow[],
  project: string,
  isListed: (sessionId: SessionId) => boolean,
): readonly SessionReportSummary[] {
  const reports = rows
    .flatMap((row) => (row.kind === "readable" && row.project === project ? [row] : []))
    .toSorted((left, right) => right.at - left.at)
  return Object.values(groupBy(reports, (report) => report.sessionId))
    .map(([latest, ...older]): SessionReportSummary => ({
      sessionId: latest.sessionId,
      standing: isListed(latest.sessionId) ? "listed" : "unlisted",
      lastSavedAt: latest.at,
      taskIds: unique([...latest.taskIds, ...older.flatMap((report) => report.taskIds)]),
      lastTaskName: latest.task.name,
      lastReportId: latest.id,
      reportCount: older.length + 1,
    }))
    .toSorted((left, right) => right.lastSavedAt - left.lastSavedAt)
}
