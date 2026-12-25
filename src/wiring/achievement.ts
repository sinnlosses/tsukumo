// 成果の配線。成果の画面（1日ぶん・暦）の読み口と、成果の日記書きを受けたときにその日の成果を数え直す口を選ぶ。

import type { AchievementProcedurePorts } from "../server/achievement/adapter/achievement-procedure.ts"
import {
  type AchievementCache,
  readAchievement,
  readAchievementCalendar,
  readDiaryDayMaterial,
} from "../server/achievement/adapter/closed-issue.ts"
import { achievementReads } from "../server/achievement/core/achievement-read.ts"
import { todayLocalDateKey } from "../server/adapter/local-time.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import {
  listDiaryDates,
  readDiaryDay,
  readDiaryIndex,
  readDiaryDayWithRecent,
  writeDiaryReply,
} from "../server/diary/adapter/diary.ts"
import { readBeadsIssuesById } from "../server/repository/adapter/beads/beads.ts"
import { readFakeBeadsIssuesById } from "../server/repository/adapter/beads/fake-beads.ts"
import type { DoneTodayRead } from "../server/session-driver/core/present-scene.ts"
import type { SessionCommandPorts } from "../server/session/core/session-command.ts"
import { parseDateKey } from "../shared/diary/date-key.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { foldPortFailure } from "./fold-port-failure.ts"
import type { SessionWorkplace } from "./session-workplace.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireAchievement(
  context: WiringContext,
  workplace: SessionWorkplace,
  achievementCache: AchievementCache,
  diagnosticLog: DiagnosticLog,
): {
  readonly rpc: AchievementProcedurePorts
  readonly sessionCommands: Pick<SessionCommandPorts, "readAchievementDay">
  /** 成果の画面を初めて開く前に `bd list` を済ませておく。待たない。 */
  readonly warmUp: () => void
  /** 今日終えたタスクの数。Beads が無い・読めない・投げたときは `unknown`。 */
  readonly doneToday: () => Promise<DoneTodayRead>
} {
  const reportFailure = failureDiagnostic(diagnosticLog, context.now)
  // 疑似セッションは偽の読み元のまま（`bd` を起こさない）。
  const readIssuesById =
    context.driver.kind === "fake" ? readFakeBeadsIssuesById : readBeadsIssuesById
  const reads = achievementReads({
    today: () => parseDateKey(todayLocalDateKey(context.now)),
    readAchievement: (date, today) => readAchievement(date, today, achievementCache),
    readAchievementCalendar: (today) => readAchievementCalendar(today, achievementCache),
    readDiaryDayMaterial: (date, today) =>
      readDiaryDayMaterial(date, today, achievementCache, (beadsIds) =>
        readIssuesById(workplace.cwd, beadsIds),
      ),
    readDiaryDay: (date) => readDiaryDay(workplace.cwd, date),
    listDiaryDates: () => listDiaryDates(workplace.cwd),
    readDiaryDayWithRecent: (day) => readDiaryDayWithRecent(workplace.cwd, day),
  })
  return {
    rpc: {
      // 読みが投げた回は足跡を残して `unavailable` に畳む。
      readAchievementDay: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-day" },
        { kind: "unavailable" },
        reads.readDay,
      ),
      // 灯りの暦（直近5週ぶん）。
      readAchievementCalendar: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-calendar" },
        { kind: "unavailable" },
        reads.readCalendar,
      ),
      // 日記帳の目次の名前。読みが投げた回は足跡（日記の文面は載せない）だけを残して空の一覧に畳む。
      readDiaryIndex: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-diary-index" },
        [],
        () => readDiaryIndex(workplace.cwd),
      ),
      // 利用者のひとこと。書きが投げた回は足跡（ひとことの文面は載せない）だけを残して `failed` に畳む。
      writeDiaryReply: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "write-diary-reply" },
        "failed",
        (input) =>
          writeDiaryReply(workplace.cwd, { ...input, writtenAtEpochMilliseconds: context.now() }),
      ),
    },
    sessionCommands: {
      readAchievementDay: reads.readReflectionDay,
    },
    warmUp: () => {
      void achievementCache.readBeads()
    },
    doneToday: foldPortFailure(
      reportFailure,
      { feature: "achievement", place: "read-done-today" },
      { kind: "unknown" },
      reads.readDoneToday,
    ),
  }
}
