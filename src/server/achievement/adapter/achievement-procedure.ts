// 成果の手続き。形は `achievementContract`。照合は束ねる側のミドルウェアが済ませている。
//
// `bd` のタイムアウト・失敗を契約のエラー（`UNAVAILABLE`、503）に訳すのはここだけで、部分的な数を出さない。
// `.beads` が無いだけなら失敗にせず `{ kind: "unknown" }` をそのまま配る。

import { implement } from "@orpc/server"

import type { AchievementDaySelection } from "../../../shared/achievement/achievement.ts"
import type { DiaryIndex } from "../../../shared/achievement/diary-index.ts"
import { achievementContract } from "../../../shared/contract/achievement.ts"
import type { ReadAchievementCalendarResult, ReadAchievementResult } from "./closed-issue.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。失敗は投げずに `unavailable` で返す。 */
export type AchievementProcedurePorts = {
  /**
   * 1日ぶんの成果（`readAchievement` と日記を束ねたもの）。
   * 「今日」を決めて見る日を検証するのは配線で、ここは選び方をそのまま渡す。
   */
  readonly readAchievementDay: (
    selection: AchievementDaySelection,
  ) => Promise<ReadAchievementResult>
  /** 灯りの暦（`readAchievementCalendar` と日記のある日を束ねたもの）。 */
  readonly readAchievementCalendar: () => Promise<ReadAchievementCalendarResult>
  /** 日記のある日ごとの日付と名前。失敗は配線が空の一覧に畳む。 */
  readonly readDiaryIndex: () => Promise<DiaryIndex>
}

export function achievementProcedure(ports: AchievementProcedurePorts) {
  const procedure = implement(achievementContract)
  return procedure.router({
    day: procedure.day.handler(async ({ input, errors }) => {
      const result = await ports.readAchievementDay(input)
      if (result.kind === "unavailable") {
        throw errors.UNAVAILABLE()
      }
      return result.achievement
    }),
    calendar: procedure.calendar.handler(async ({ errors }) => {
      const result = await ports.readAchievementCalendar()
      if (result.kind === "unavailable") {
        throw errors.UNAVAILABLE()
      }
      return result.calendar
    }),
    diaryIndex: procedure.diaryIndex.handler(() => ports.readDiaryIndex()),
  })
}
