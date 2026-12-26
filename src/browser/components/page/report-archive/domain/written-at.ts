// 保存した1件を書いた日と時刻の字。

import type { ArchivedReportRow } from "../../../../../shared/session/report-archive.ts"
import { clockTime, zonedDateTime } from "../../../../utils/clock.ts"
import { dayLabel } from "../../../../utils/day-label.ts"

export type WrittenAt = { readonly date: string; readonly time: string }

/** 開けない1件は時刻の欄を持たないので、ID の綴り（`<YYYY-MM-DD>-<HHmmss>-…`）から日と時刻を読む。 */
export function writtenAtOf(
  row:
    | Pick<Extract<ArchivedReportRow, { readonly kind: "readable" }>, "id" | "at">
    | Pick<Extract<ArchivedReportRow, { readonly kind: "unreadable" }>, "id">,
  timeZone: string,
): WrittenAt {
  if ("at" in row) {
    const at = zonedDateTime(row.at, timeZone)
    return { date: dayLabel(at.toPlainDate()), time: clockTime(at) }
  }
  return {
    date: dayLabel(Temporal.PlainDate.from(row.id.slice(0, 10))),
    time: `${row.id.slice(11, 13)}:${row.id.slice(13, 15)}`,
  }
}
