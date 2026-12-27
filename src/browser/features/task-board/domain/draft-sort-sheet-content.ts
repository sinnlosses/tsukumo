// ドラフトの分類の場面に並べるドラフトの札。一覧の順のまま、ドラフトの全件を札にする。

import { hasTaskStatus, type TaskSummaryItem } from "../../../../shared/repository/task-summary.ts"
import { codeSpanParts } from "../../../domain/code-span.ts"
import { clockDateTime, monthDayTime, zonedDateTime } from "../../../utils/clock.ts"
import { choiceOf, type DraftSortState } from "./draft-sort.ts"
import { boardEntries } from "./task-board-content.ts"
import type { DraftSortCard } from "./task-board-view.ts"

const BODY_HEAD_LENGTH = 140

export function draftTasksOf(items: readonly TaskSummaryItem[]): readonly TaskSummaryItem[] {
  return items.filter((task) => hasTaskStatus(task, "draft"))
}

/** 経過は、`openedAt`（分類の場面を開いた時刻）と作成時刻の `timeZone` の暦日の差。 */
export function draftSortCardsOf(
  drafts: readonly TaskSummaryItem[],
  sort: DraftSortState,
  openedAt: number,
  timeZone: string,
): readonly DraftSortCard[] {
  const openedDate = zonedDateTime(openedAt, timeZone).toPlainDate()
  return boardEntries(drafts).map(({ task, state }) => ({
    id: task.id,
    state,
    ...(task.difficulty === undefined ? {} : { difficulty: task.difficulty }),
    summary: codeSpanParts(task.summary),
    fromIntake: task.fromIntake === true,
    bodyHead: bodyHeadOf(task.body),
    choice: choiceOf(sort, task.id),
    reason: sort.reasons[task.id] ?? "",
    registered: registeredOf(zonedDateTime(task.createdAtEpochMilliseconds, timeZone), openedDate),
  }))
}

function registeredOf(
  createdAt: Temporal.ZonedDateTime,
  openedDate: Temporal.PlainDate,
): DraftSortCard["registered"] {
  return {
    age: ageLabelOf(openedDate.since(createdAt.toPlainDate(), { largestUnit: "day" }).days),
    title: `${monthDayTime(createdAt)} に登録`,
    dateTime: clockDateTime(createdAt),
  }
}

/** 場面を開いたあとに登録された課題は差が負になるので、「今日」に含める。 */
function ageLabelOf(days: number): string {
  if (days <= 0) {
    return "今日"
  }
  return days === 1 ? "昨日" : `${String(days)}日前`
}

function bodyHeadOf(body: string): string {
  const head = body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .join(" ")
  return head.length > BODY_HEAD_LENGTH ? `${head.slice(0, BODY_HEAD_LENGTH)}…` : head
}
