// セッションの一覧の行の組み立て。材料は、切り替え先の一覧（`SessionState.sessions`）と、保存したレポートの索引。

import { countBy } from "remeda"

import type { ReportArchiveId } from "../../../shared/session/report-archive.ts"
import type { SessionChoice, SessionPin } from "../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionReportSummary } from "../../../shared/session/session-report-index.ts"
import { clockTime, monthDayTime, zonedDateTime } from "../../utils/clock.ts"
import { shortSessionIds } from "./session-short-id.ts"

/** 一覧の日の区切り（見本の「今日」「昨日」「それより前」）。 */
export type SessionSwitcherGroup = "today" | "yesterday" | "earlier"

export const SESSION_SWITCHER_GROUP_LABELS = {
  today: "今日",
  yesterday: "昨日",
  earlier: "それより前",
} as const satisfies Record<SessionSwitcherGroup, string>

export type SessionSwitcherRow = {
  readonly kind: "session"
  readonly sessionId: SessionId
  readonly shortId: string
  /** SDK の見出し。無いかコマンドだけなら、タスクか最初のやり取りの題に置き換える。どれも無ければ {@link NO_HEADING_LABEL}。 */
  readonly heading: string
  readonly headingShared: boolean
  readonly group: SessionSwitcherGroup
  /** いま出している行は始まった時刻に「〜」を添え、ほかは最終更新時刻。 */
  readonly timeLabel: string
  /** 右の欄の見出しの横に出す、始まり〜最終更新の範囲（`9/26 20:10 – 23:05`）。 */
  readonly rangeLabel: string
  /** 新しいレポートの分が先頭。レポートを保存していなければ空。 */
  readonly taskIds: readonly string[]
  readonly current: boolean
  readonly worktree: string
  readonly inCurrentWorktree: boolean
  /** 別のウィンドウの tsukumo がいま開いているか。いまの行は使用中にしない。 */
  readonly occupiedElsewhere: boolean
  readonly pin?: SessionPin
}

/** 会話の記録が一覧に無く、保存したレポートだけがある行。切り替え先にはならない。 */
type SessionReportOnlyRow = {
  readonly kind: "report-only"
  /** 保存したレポートの `sessionId` と照合する値。切り替えに渡せないよう `SessionId` にしない。 */
  readonly key: string
  readonly shortId: string
  readonly heading: string
  readonly headingShared: boolean
  readonly group: SessionSwitcherGroup
  readonly timeLabel: string
  readonly taskIds: readonly string[]
  readonly lastReportId: ReportArchiveId
  readonly reportCount: number
}

type SessionListRow = SessionSwitcherRow | SessionReportOnlyRow

/** 見出しが無い（SDK の `summary` が空・読めない）行に代わりに出す字。 */
export const NO_HEADING_LABEL = "（題なし）"

/** `/` で始まる語と、引数1つまで。 */
const COMMAND_ONLY = /^\/\S+(?:\s+\S+)?$/u

/** `sessions` の順のあとに、レポートだけの行を新しい順で並べる。`firstTurnTitle` はいまのセッションの最初のやり取りの題。 */
export function sessionListRows(input: {
  readonly sessions: readonly SessionChoice[]
  readonly reports: readonly SessionReportSummary[]
  readonly currentSessionId?: SessionId
  readonly firstTurnTitle?: string
  readonly occupied: ReadonlySet<string>
  readonly shortIds: ReadonlyMap<string, string>
  readonly chatMode: boolean
  readonly at: number
  readonly timeZone: string
}): readonly SessionListRow[] {
  const { sessions, reports, currentSessionId, shortIds, timeZone } = input
  const today = zonedDateTime(input.at, timeZone).toPlainDate()
  const reportOf = new Map(reports.map((report) => [report.sessionId, report]))
  const shown = new Set(sessions.map((session) => session.sessionId))
  const reportOnly = input.chatMode
    ? []
    : reports.filter(
        ({ sessionId, standing }) =>
          standing === "unlisted" && !shown.has(sessionId) && sessionId !== currentSessionId,
      )
  const reportOnlyShortIds = shortSessionIds([
    ...shortIds.keys(),
    ...reportOnly.map((report) => report.sessionId),
  ])

  const rows = [
    ...sessions.map((session) => {
      const current = session.sessionId === currentSessionId
      const report = reportOf.get(session.sessionId)
      const started = zonedDateTime(session.startedAt, timeZone)
      const modified = zonedDateTime(session.lastModified, timeZone)
      const sameDay = started.toPlainDate().equals(modified.toPlainDate())
      return {
        kind: "session" as const,
        sessionId: session.sessionId,
        shortId: shortIds.get(session.sessionId) ?? "",
        heading: headingOf({
          named: session.heading,
          taskName: report?.lastTaskName,
          firstTurnTitle: current ? input.firstTurnTitle : undefined,
        }),
        ...datedLabels(modified, today),
        ...(current && { timeLabel: `${clockTime(started)}〜` }),
        rangeLabel: `${monthDayTime(started)} – ${sameDay ? clockTime(modified) : monthDayTime(modified)}`,
        taskIds: report?.taskIds ?? [],
        current,
        worktree: session.worktree,
        inCurrentWorktree: session.inCurrentWorktree,
        ...(session.pin === undefined ? {} : { pin: session.pin }),
        occupiedElsewhere: !current && input.occupied.has(session.sessionId),
      }
    }),
    ...reportOnly
      .toSorted((left, right) => right.lastSavedAt - left.lastSavedAt)
      .map((report) => ({
        kind: "report-only" as const,
        key: report.sessionId,
        shortId: reportOnlyShortIds.get(report.sessionId) ?? "",
        heading: report.lastTaskName,
        ...datedLabels(zonedDateTime(report.lastSavedAt, timeZone), today),
        taskIds: report.taskIds,
        lastReportId: report.lastReportId,
        reportCount: report.reportCount,
      })),
  ]
  const headingCounts = countBy(rows, (row) => row.heading)
  return rows.map((row) => ({ ...row, headingShared: (headingCounts[row.heading] ?? 0) > 1 }))
}

function headingOf(candidates: {
  readonly named?: string
  readonly taskName?: string
  readonly firstTurnTitle?: string
}): string {
  const { named, taskName, firstTurnTitle } = candidates
  if (named !== undefined && !isCommandOnly(named)) {
    return named
  }
  if (taskName !== undefined) {
    return taskName
  }
  return firstTurnTitle !== undefined && !isCommandOnly(firstTurnTitle)
    ? firstTurnTitle
    : (named ?? NO_HEADING_LABEL)
}

function isCommandOnly(title: string): boolean {
  return COMMAND_ONLY.test(title.trim())
}

function datedLabels(
  at: Temporal.ZonedDateTime,
  today: Temporal.PlainDate,
): Pick<SessionListRow, "group" | "timeLabel"> {
  const group = groupOf(at.toPlainDate(), today)
  return { group, timeLabel: group === "earlier" ? monthDayTime(at) : clockTime(at) }
}

function groupOf(date: Temporal.PlainDate, today: Temporal.PlainDate): SessionSwitcherGroup {
  if (date.equals(today)) {
    return "today"
  }
  return date.equals(today.subtract({ days: 1 })) ? "yesterday" : "earlier"
}
