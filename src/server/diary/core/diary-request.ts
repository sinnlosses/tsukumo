// 振り返り1回ぶんの依頼（`DiaryWriteRequest`）の組み立て。

import {
  achievementReflectionRequestText,
  type DailyAchievement,
  isEmptyAchievementDay,
} from "../../../shared/achievement/achievement.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DiaryWriteRequest } from "./diary-writer.ts"

/** その日の成果を数え直す口。読めない日は undefined。 */
export type ReadAchievementDay = (date: DateKey) => Promise<DailyAchievement | undefined>

/** 依頼を組めた、または、その日の成果が読めない・空の日で断る。 */
export type DiaryRequestResult =
  | { readonly kind: "request"; readonly request: DiaryWriteRequest }
  | { readonly kind: "unavailable" }

/**
 * その日の成果を読み、書き手へ渡す依頼を組む。
 * `readAchievementDay` が例外を投げても、成果が読めない日として畳む（常駐プロセスは落とさない）。
 */
export async function buildDiaryWriteRequest(
  date: DateKey,
  model: string,
  readAchievementDay: ReadAchievementDay,
): Promise<DiaryRequestResult> {
  const achievement = await readSafely(date, readAchievementDay)
  if (
    achievement === undefined ||
    achievement.kind !== "known" ||
    isEmptyAchievementDay(achievement.doneTasks)
  ) {
    return { kind: "unavailable" }
  }

  const requestText = achievementReflectionRequestText({
    date,
    today: achievement.today,
    doneTasks: achievement.doneTasks,
    graduations: achievement.graduations,
    milestones: achievement.milestones,
    alreadyWritten: achievement.diary.kind === "written",
  })
  return {
    kind: "request",
    request: { date, doneTasks: achievement.doneTasks, requestText, model },
  }
}

async function readSafely(
  date: DateKey,
  readAchievementDay: ReadAchievementDay,
): ReturnType<ReadAchievementDay> {
  try {
    return await readAchievementDay(date)
  } catch {
    // 成果が読めない日は成果なしとして扱う
    return undefined
  }
}
