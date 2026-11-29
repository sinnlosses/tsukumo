// 運ぶのは日付と名前だけ。名前は日記の文面なのでログ・診断の記録に出さない。

import { z } from "zod"

import { dateKeySchema, type DateKey } from "../diary/date-key.ts"

/** 日記のある日1件。名前を書く前の日記・読めない日記は `dayName` が無い。 */
export type DiaryIndexEntry = {
  readonly date: DateKey
  readonly dayName?: string
}

/** 日記のある日ごとの並び（新しい順）。 */
export type DiaryIndex = readonly DiaryIndexEntry[]

export const diaryIndexSchema = z
  .array(z.object({ date: dateKeySchema, dayName: z.string().optional() }))
  .readonly() satisfies z.ZodType<DiaryIndex>
