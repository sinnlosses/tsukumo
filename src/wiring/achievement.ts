// 成果の配線。成果の画面（1日ぶん・暦）の読み口と、成果の日記書きを受けたときにその日の成果を数え直す口を選ぶ。

import type { AchievementProcedurePorts } from "../server/achievement/adapter/achievement-procedure.ts"
import {
  type AchievementCache,
  readAchievement,
  readAchievementCalendar,
  readDiaryDayMaterial,
} from "../server/achievement/adapter/closed-issue.ts"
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
import { resolveAchievementDateKey } from "../shared/achievement/achievement.ts"
import { parseDateKey } from "../shared/diary/date-key.ts"
import { failureDiagnostic } from "./failure-diagnostic.ts"
import { foldPortFailure } from "./fold-port-failure.ts"
import type { WiringContext } from "./wiring-context.ts"

export function wireAchievement(
  context: WiringContext,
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
  const readDay: AchievementProcedurePorts["readAchievementDay"] = async (selection) => {
    const today = parseDateKey(todayLocalDateKey(context.now))
    if (today === undefined) {
      return { kind: "unavailable" }
    }
    const dateKey = resolveAchievementDateKey(selection, today)
    const [result, diary] = await Promise.all([
      readAchievement(dateKey, today, achievementCache),
      readDiaryDay(context.cwd, dateKey),
    ])
    return result.kind === "ok" && result.achievement.kind === "known"
      ? { kind: "ok", achievement: { ...result.achievement, diary } }
      : result
  }
  const readCalendar: AchievementProcedurePorts["readAchievementCalendar"] = async () => {
    const today = parseDateKey(todayLocalDateKey(context.now))
    if (today === undefined) {
      return { kind: "unavailable" }
    }
    const [result, diaryDates] = await Promise.all([
      readAchievementCalendar(today, achievementCache),
      listDiaryDates(context.cwd),
    ])
    return result.kind === "ok" && result.calendar.kind === "known"
      ? { kind: "ok", calendar: { ...result.calendar, diaryDates } }
      : result
  }
  return {
    rpc: {
      // 見る日の検証・今日への丸め込みも呼ぶたびに済ませ、`readAchievement` には検証済みの日付キーだけを渡す。
      // 日記はここで合わせる（`readAchievement` は数だけを持ち、日記の置き場を知らない）。
      // 読みが投げた回は足跡を残して `unavailable` に畳む。
      readAchievementDay: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-day" },
        { kind: "unavailable" },
        readDay,
      ),
      // 灯りの暦（直近5週ぶん）。日記のある日の一覧もここで合わせる。
      readAchievementCalendar: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-calendar" },
        { kind: "unavailable" },
        readCalendar,
      ),
      // 日記帳の目次の名前。読みが投げた回は足跡（日記の文面は載せない）だけを残して空の一覧に畳む。
      readDiaryIndex: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "read-diary-index" },
        [],
        () => readDiaryIndex(context.cwd),
      ),
      // 利用者のひとこと。書きが投げた回は足跡（ひとことの文面は載せない）だけを残して `failed` に畳む。
      writeDiaryReply: foldPortFailure(
        reportFailure,
        { feature: "achievement", place: "write-diary-reply" },
        "failed",
        (input) =>
          writeDiaryReply(context.cwd, { ...input, writtenAtEpochMilliseconds: context.now() }),
      ),
    },
    sessionCommands: {
      // 読めなかった・Beads が読めない日は `undefined` に畳み、断る理由はコマンドの受け手が決める。
      readAchievementDay: async (date) => {
        const today = parseDateKey(todayLocalDateKey(context.now))
        if (today === undefined) {
          return undefined
        }
        const result = await readDiaryDayMaterial(date, today, achievementCache, (beadsIds) =>
          readIssuesById(context.cwd, beadsIds),
        )
        return result.kind === "ok" ? readDiaryDayWithRecent(context.cwd, result.day) : undefined
      },
    },
    warmUp: () => {
      void achievementCache.readBeads()
    },
    doneToday: foldPortFailure(
      reportFailure,
      { feature: "achievement", place: "read-done-today" },
      { kind: "unknown" },
      async (): Promise<DoneTodayRead> => {
        const today = parseDateKey(todayLocalDateKey(context.now))
        if (today === undefined) {
          return { kind: "unknown" }
        }
        const result = await readAchievement(today, today, achievementCache)
        return result.kind === "ok" && result.achievement.kind === "known"
          ? { kind: "known", count: result.achievement.doneTasks.length }
          : { kind: "unknown" }
      },
    ),
  }
}
