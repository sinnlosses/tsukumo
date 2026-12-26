// 一覧の絞り込み。語・エピック・作業先を重ねる。条件は保存も hash にも持たない。
// エピックは保存物に無いので、いまのタスクの一覧から ID で引く。

import { uniqueBy } from "remeda"

import type { TaskEpic, TaskSummaryResult } from "../../../../../shared/repository/task-summary.ts"
import type { ArchivedReportRow } from "../../../../../shared/session/report-archive.ts"

export type ArchiveFilter = {
  readonly word: string
  readonly epic?: TaskEpic
  readonly project?: string
}

export const NO_ARCHIVE_FILTER: ArchiveFilter = { word: "" }

export type TaskEpicTable = ReadonlyMap<string, TaskEpic>

export function taskEpicTable(tasks: TaskSummaryResult): TaskEpicTable {
  return new Map(
    tasks.kind === "known"
      ? tasks.items.flatMap((task) => (task.epic === undefined ? [] : [[task.id, task.epic]]))
      : [],
  )
}

export function epicsOfTasks(
  taskIds: readonly string[],
  table: TaskEpicTable,
): readonly TaskEpic[] {
  return uniqueBy(
    taskIds.flatMap((taskId) => table.get(taskId) ?? []),
    (epic) => epic.id,
  )
}

/** 開けない1件は照らすものを持たないので、条件が1つでもあれば落ちる。 */
export function filterArchive(
  rows: readonly ArchivedReportRow[],
  filter: ArchiveFilter,
  table: TaskEpicTable,
): readonly ArchivedReportRow[] {
  const word = filter.word.trim().toLowerCase()
  const { epic, project } = filter
  if (word === "" && epic === undefined && project === undefined) {
    return rows
  }
  return rows.filter(
    (row) =>
      row.kind === "readable" &&
      [...row.taskIds, row.task.name, row.conclusion].some((text) =>
        text.toLowerCase().includes(word),
      ) &&
      (epic === undefined ||
        epicsOfTasks(row.taskIds, table).some((candidate) => candidate.id === epic.id)) &&
      (project === undefined || row.project === project),
  )
}

/** 語がタスクの ID そのものなら、その ID。当たらなければ空文字。 */
export function matchedTaskId(taskIds: readonly string[], word: string): string {
  const wanted = word.trim().toLowerCase()
  return taskIds.find((taskId) => taskId.toLowerCase() === wanted) ?? ""
}
