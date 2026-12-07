// 使用記録（`~/.tsukumo/report-usage/<YYYY-MM-DD>.jsonl`）の直近の行を、集計が読む5種類の行に読み分ける。

import { dateFileNames, readJsonLines } from "../../src/server/adapter/lib/jsonl.ts"
import {
  type CountedRecord,
  countedSchema,
  isFakeSessionRow,
  recordSchema,
  rejectionSchema,
  type RejectionRecord,
  type SpeechCountRow,
  speechCountSchema,
  type SpeechRejectionRow,
  speechRejectionSchema,
  type UsageRecord,
} from "./report-usage-row.ts"

/**
 * 今日を含む直近 `dayCount` 日の記録を、日付でファイルを絞って読む（壊れた行は読み飛ばす）。
 * `startDate`・`endDate` は読んだ期間の両端の日付（`YYYY-MM-DD`）。
 */
export function readRecentRecords(
  root: string,
  dayCount: number,
  withFake: boolean,
): {
  readonly startDate: string
  readonly endDate: string
  readonly records: readonly UsageRecord[]
  readonly rejections: readonly RejectionRecord[]
  readonly counts: readonly CountedRecord[]
  readonly speechRejections: readonly SpeechRejectionRow[]
  readonly speechCounts: readonly SpeechCountRow[]
  readonly fakeCount: number
} {
  const endDate = Temporal.Now.plainDateISO().toString()
  const startDate = Temporal.PlainDate.from(endDate)
    .subtract({ days: dayCount - 1 })
    .toString()
  const allRaws = dateFileNames(root)
    .filter((name) => {
      const date = name.slice(0, 10)
      return date >= startDate && date <= endDate
    })
    .flatMap((name) => readJsonLines(`${root}/${name}`))
  const raws = withFake ? allRaws : allRaws.filter((raw) => !isFakeSessionRow(raw))
  return {
    startDate,
    endDate,
    fakeCount: allRaws.length - raws.length,
    records: raws.flatMap((raw) => {
      const record = recordSchema.safeParse(raw)
      return record.success ? [record.data] : []
    }),
    rejections: raws.flatMap((raw) => {
      const rejection = rejectionSchema.safeParse(raw)
      return rejection.success ? [rejection.data] : []
    }),
    counts: raws.flatMap((raw) => {
      const counted = countedSchema.safeParse(raw)
      return counted.success ? [counted.data] : []
    }),
    speechRejections: raws.flatMap((raw) => {
      const speechRejection = speechRejectionSchema.safeParse(raw)
      return speechRejection.success ? [speechRejection.data] : []
    }),
    speechCounts: raws.flatMap((raw) => {
      const speechCount = speechCountSchema.safeParse(raw)
      return speechCount.success ? [speechCount.data] : []
    }),
  }
}
