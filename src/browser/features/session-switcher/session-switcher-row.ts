// セッションの一覧の行の組み立て。材料は、切り替え先の一覧（`SessionState.sessions`）と、保存したレポートの索引。

import type { ReportArchiveId } from "../../../shared/session/report-archive.ts"
import type { SessionChoice, SessionPin } from "../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionReportSummary } from "../../../shared/session/session-report-index.ts"
import { clockTime, monthDayTime, zonedDateTime } from "../../utils/clock.ts"
import { shortSessionIds } from "./session-short-id.ts"

type SessionSwitcherGroup = "today" | "yesterday" | "earlier"

export const SESSION_SWITCHER_GROUP_LABELS = {
  today: "今日",
  yesterday: "昨日",
} as const satisfies Record<Exclude<SessionSwitcherGroup, "earlier">, string>

type SessionRowDate = {
  /** 最後に動いた時刻（エポックミリ秒）。レポートだけの行は最後に保存した時刻。 */
  readonly updatedAt: number
  readonly group: SessionSwitcherGroup
  readonly dayLabel: string
  /** 今日と昨日は時刻だけ、それより前は日付も付ける。いま出している行は始まった時刻に「〜」を添える。 */
  readonly timeLabel: string
  /** `timeLabel` から日付を省いたもの。 */
  readonly clockLabel: string
}

export type SessionSwitcherRow = SessionRowDate & {
  readonly kind: "session"
  readonly sessionId: SessionId
  readonly shortId: string
  /** SDK の見出し。無いかコマンドだけなら、タスクか最初のやり取りの題に置き換える。どれも無ければ {@link NO_HEADING_LABEL}。 */
  readonly heading: string
  /** 置き換える前の SDK の見出し。無ければ空。題を付け直す欄は、これから始める（`heading` だとタスクの題を保存しうる）。 */
  readonly ownHeading: string
  /** 始まり〜最終更新の範囲（`9/26 20:10 – 23:05`）。 */
  readonly rangeLabel: string
  /** 新しいレポートの分が先頭。レポートを保存していなければ空。 */
  readonly taskIds: readonly string[]
  /** `taskIds` の先頭のタスクの題。レポートを保存していなければ無い。 */
  readonly leadTaskName?: string
  readonly current: boolean
  readonly worktree: string
  readonly inCurrentWorktree: boolean
  /** 別のウィンドウの tsukumo がいま開いているか。いまの行は使用中にしない。 */
  readonly occupiedElsewhere: boolean
  readonly pin?: SessionPin
}

/** 会話の記録が一覧に無く、保存したレポートだけがある行。切り替え先にはならない。 */
export type SessionReportOnlyRow = SessionRowDate & {
  readonly kind: "report-only"
  /** 保存したレポートの `sessionId` と照合する値。切り替えに渡せないよう `SessionId` にしない。 */
  readonly key: string
  readonly shortId: string
  readonly heading: string
  readonly taskIds: readonly string[]
  readonly leadTaskName: string
  readonly lastReportId: ReportArchiveId
  readonly reportCount: number
}

export type SessionListRow = SessionSwitcherRow | SessionReportOnlyRow

/** レポートだけの行を選んだときに、切り替えられないわけとして出す字。 */
export const REPORT_ONLY_NOT_LISTED = "会話の記録が一覧に無い"

/** 見出しが無い（SDK の `summary` が空・読めない）行に代わりに出す字。 */
const NO_HEADING_LABEL = "（題なし）"

/** いまのセッションに、題もやり取りもまだ無いときの題。 */
const NEW_SESSION_TITLE = "新しいセッション"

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

  return [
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
        ownHeading: session.heading ?? "",
        ...rowDate(modified, today),
        ...(current && {
          timeLabel: `${clockTime(started)}〜`,
          clockLabel: `${clockTime(started)}〜`,
        }),
        rangeLabel: `${monthDayTime(started)} – ${sameDay ? clockTime(modified) : monthDayTime(modified)}`,
        taskIds: report?.taskIds ?? [],
        ...(report !== undefined && { leadTaskName: report.lastTaskName }),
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
        ...rowDate(zonedDateTime(report.lastSavedAt, timeZone), today),
        taskIds: report.taskIds,
        leadTaskName: report.lastTaskName,
        lastReportId: report.lastReportId,
        reportCount: report.reportCount,
      })),
  ]
}

type HeadingCandidates = {
  /** 一覧の見出し（`SessionChoice.heading`）。 */
  readonly named?: string
  readonly taskName?: string
  readonly firstTurnTitle?: string
}

/** いまのセッションの題。出す字が無ければ、最初のやり取りの題がコマンドだけでもそれを出す。 */
export function currentSessionTitle(candidates: HeadingCandidates): string {
  return chosenHeading(candidates) ?? candidates.firstTurnTitle ?? NEW_SESSION_TITLE
}

function headingOf(candidates: HeadingCandidates): string {
  return chosenHeading(candidates) ?? NO_HEADING_LABEL
}

function chosenHeading({ named, taskName, firstTurnTitle }: HeadingCandidates): string | undefined {
  if (named !== undefined && !isCommandOnly(named)) {
    return named
  }
  if (taskName !== undefined) {
    return taskName
  }
  return firstTurnTitle !== undefined && !isCommandOnly(firstTurnTitle) ? firstTurnTitle : named
}

function isCommandOnly(title: string): boolean {
  return COMMAND_ONLY.test(title.trim())
}

function rowDate(at: Temporal.ZonedDateTime, today: Temporal.PlainDate): SessionRowDate {
  const group = groupOf(at.toPlainDate(), today)
  const clockLabel = clockTime(at)
  const dated = { updatedAt: at.epochMilliseconds, group, clockLabel }
  if (group !== "earlier") {
    return { ...dated, dayLabel: SESSION_SWITCHER_GROUP_LABELS[group], timeLabel: clockLabel }
  }
  const monthDay = `${String(at.month)}/${String(at.day)}`
  return {
    ...dated,
    dayLabel: at.year === today.year ? monthDay : `${String(at.year)}/${monthDay}`,
    timeLabel: monthDayTime(at),
  }
}

function groupOf(date: Temporal.PlainDate, today: Temporal.PlainDate): SessionSwitcherGroup {
  if (date.equals(today)) {
    return "today"
  }
  return date.equals(today.subtract({ days: 1 })) ? "yesterday" : "earlier"
}
