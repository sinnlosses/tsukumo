// 成果の読みの合成。「今日」を決め、Beads から数えた成果と日記の読みを合わせる。
// 中身（Beads・日記の置き場・OS のタイムゾーン）はポートで受ける。

import type { AchievementCalendar } from "../../../shared/achievement/achievement-calendar.ts"
import {
  resolveAchievementDateKey,
  type AchievementDaySelection,
  type DailyAchievement,
  type DiaryDayRead,
} from "../../../shared/achievement/achievement.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DailyDiaryStatus } from "../../../shared/diary/diary.ts"

type BeadsUnavailable = { readonly kind: "unavailable" }

/** 成果を1日ぶん読んだ結果。`unavailable` は呼び出し側が 503 にする。 */
export type ReadAchievementResult =
  | { readonly kind: "ok"; readonly achievement: DailyAchievement }
  | BeadsUnavailable

/** 灯りの暦を読んだ結果。`unavailable` は呼び出し側が 503 にする。 */
export type ReadAchievementCalendarResult =
  | { readonly kind: "ok"; readonly calendar: AchievementCalendar }
  | BeadsUnavailable

/** 日記の依頼文の材料を読んだ結果。`unknown` は `.beads` が無い。 */
export type ReadDiaryDayMaterialResult =
  | { readonly kind: "ok"; readonly day: DiaryDayRead }
  | { readonly kind: "unknown" }
  | BeadsUnavailable

/** 合成が読むポート。 */
export type AchievementReadPorts = {
  /** サーバのローカル時刻の今日。決められないときは undefined。読みのたびに呼ぶ（日付の変わり目を跨いでも今日を取り違えない）。 */
  readonly today: () => DateKey | undefined
  readonly readAchievement: (date: DateKey, today: DateKey) => Promise<ReadAchievementResult>
  readonly readAchievementCalendar: (today: DateKey) => Promise<ReadAchievementCalendarResult>
  readonly readDiaryDayMaterial: (
    date: DateKey,
    today: DateKey,
  ) => Promise<ReadDiaryDayMaterialResult>
  readonly readDiaryDay: (date: DateKey) => Promise<DailyDiaryStatus>
  readonly listDiaryDates: () => Promise<readonly DateKey[]>
  readonly readDiaryDayWithRecent: (day: DiaryDayRead) => Promise<DiaryDayRead>
}

type DoneTodayCount =
  | { readonly kind: "known"; readonly count: number }
  | { readonly kind: "unknown" }

export function achievementReads(ports: AchievementReadPorts) {
  return {
    /** 1日ぶんの成果に、その日の日記の状態を合わせる。 */
    readDay: (selection: AchievementDaySelection) =>
      onToday(ports.today, UNAVAILABLE, async (today): Promise<ReadAchievementResult> => {
        const date = resolveAchievementDateKey(selection, today)
        const [result, diary] = await Promise.all([
          ports.readAchievement(date, today),
          ports.readDiaryDay(date),
        ])
        return result.kind === "ok" && result.achievement.kind === "known"
          ? { kind: "ok", achievement: { ...result.achievement, diary } }
          : result
      }),
    /** 灯りの暦に、日記のある日の一覧を合わせる。 */
    readCalendar: () =>
      onToday(ports.today, UNAVAILABLE, async (today): Promise<ReadAchievementCalendarResult> => {
        const [result, diaryDates] = await Promise.all([
          ports.readAchievementCalendar(today),
          ports.listDiaryDates(),
        ])
        return result.kind === "ok" && result.calendar.kind === "known"
          ? { kind: "ok", calendar: { ...result.calendar, diaryDates } }
          : result
      }),
    /** 日記の依頼文の材料。`date` は今日へ丸めない。読めない日は undefined。 */
    readReflectionDay: (date: DateKey) =>
      onToday(ports.today, undefined, async (today) => {
        const result = await ports.readDiaryDayMaterial(date, today)
        return result.kind === "ok" ? ports.readDiaryDayWithRecent(result.day) : undefined
      }),
    readDoneToday: () =>
      onToday(ports.today, UNKNOWN, async (today): Promise<DoneTodayCount> => {
        const result = await ports.readAchievement(today, today)
        return result.kind === "ok" && result.achievement.kind === "known"
          ? { kind: "known", count: result.achievement.doneTasks.length }
          : UNKNOWN
      }),
  }
}

const UNAVAILABLE = { kind: "unavailable" } as const satisfies BeadsUnavailable

const UNKNOWN = { kind: "unknown" } as const satisfies DoneTodayCount

async function onToday<Result>(
  today: AchievementReadPorts["today"],
  unresolved: Result,
  read: (today: DateKey) => Promise<Result>,
): Promise<Result> {
  const resolved = today()
  return resolved === undefined ? unresolved : read(resolved)
}
