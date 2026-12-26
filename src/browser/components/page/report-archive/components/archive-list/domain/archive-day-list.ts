// 一覧の行（新しい順）を、日の見出しごとにまとめる。

import type { ArchivedReportRow } from "../../../../../../../shared/session/report-archive.ts"
import { writtenAtOf } from "../../../domain/written-at.ts"

export type ArchiveDay = {
  readonly label: string
  readonly rows: readonly { readonly time: string; readonly row: ArchivedReportRow }[]
}

export function archiveDaysOf(
  rows: readonly ArchivedReportRow[],
  timeZone: string,
): readonly ArchiveDay[] {
  return rows.reduce<readonly ArchiveDay[]>((days, row) => {
    const { date: label, time } = writtenAtOf(row, timeZone)
    const last = days.at(-1)
    return last?.label === label
      ? [...days.slice(0, -1), { label, rows: [...last.rows, { time, row }] }]
      : [...days, { label, rows: [{ time, row }] }]
  }, [])
}
