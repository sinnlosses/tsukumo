// 成果の手続きの契約。
// 運ぶのはタスクの ID と要約・数・日記と、利用者が日記に返すひとことで、会話の文面は入らない。

import { oc } from "@orpc/contract"
import { z } from "zod"

import { achievementCalendarSchema } from "../achievement/achievement-calendar.ts"
import {
  achievementDaySelectionSchema,
  dailyAchievementSchema,
} from "../achievement/achievement.ts"
import { diaryIndexSchema } from "../achievement/diary-index.ts"
import { dateKeySchema } from "../diary/date-key.ts"

/**
 * `.beads` があるのに `bd` が落ちた・時間切れ（部分的な数を出さない）。
 * `.beads` が無いだけなら失敗にせず `{ kind: "unknown" }` を返す。
 */
const achievementErrors = oc.errors({ UNAVAILABLE: { status: 503 } })

/** ひとことを受け付けなかった理由。文の判定の2つと、保存の結果の3つ。 */
const DIARY_REPLY_REJECTED_REASONS = [
  "too-long",
  "has-line-break",
  "no-diary",
  "unreadable",
  "unsaved",
] as const

const replyErrors = oc.errors({
  REPLY_REJECTED: {
    status: 422,
    data: z.object({ reason: z.enum(DIARY_REPLY_REJECTED_REASONS) }),
  },
})

export const achievementContract = {
  /** 1日ぶんの成果（成果の画面と日記帳の見開きが読む）。 */
  day: achievementErrors.input(achievementDaySelectionSchema).output(dailyAchievementSchema),
  /** 灯りの暦（今日を含む直近5週ぶん）。 */
  calendar: achievementErrors.output(achievementCalendarSchema),
  /** 日記のある日ごとの日付と名前。 */
  diaryIndex: achievementErrors.output(diaryIndexSchema),
  /**
   * その日の日記に、利用者のひとことを残す（空の文なら消す）。書いたあと画面は `day` を取り直す。
   * 運ぶのは利用者が書いた文なので、会話の内容と同じに扱う。
   */
  reply: replyErrors.input(z.object({ date: dateKeySchema, body: z.string() })).output(z.void()),
}
