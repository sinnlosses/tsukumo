// 一覧と、開いている1件を取る。指定が無ければ、いちばん新しい読める1件を開く。
// 狭い幅は一覧か紙のどちらか1つなので、指定が無ければ何も開かない。

import { skipToken, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import type {
  ArchivedReportRow,
  ReportArchiveId,
} from "../../../../../shared/session/report-archive.ts"
import { usePhoneWidth } from "../../../../hooks/use-phone-width.ts"
import { rpc } from "../../../../stores/rpc.ts"
import {
  selectArchivedReport,
  useOpenReportId,
  useOpenReportTaskId,
} from "../../../../stores/screen.tsx"
import { useSession } from "../../../../stores/session.ts"
import type { ArchivePaperView } from "../components/archive-paper/archive-paper.tsx"
import {
  type ArchiveFilter,
  filterArchive,
  NO_ARCHIVE_FILTER,
  type TaskEpicTable,
  taskEpicTable,
} from "../domain/archive-filter.ts"

export type ArchiveListView =
  | { readonly kind: "loading" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "listed"; readonly rows: readonly ArchivedReportRow[] }

export type ReportArchiveModel = {
  readonly list: ArchiveListView
  /** 絞り込んだあとの行。 */
  readonly shown: readonly ArchivedReportRow[]
  readonly filter: ArchiveFilter
  readonly setFilter: (filter: ArchiveFilter) => void
  readonly epics: TaskEpicTable
  readonly phone: boolean
  readonly openId: ReportArchiveId | "none"
  /** 一覧で見えるところへ送る行。 */
  readonly revealId: ReportArchiveId | "none"
  readonly openedTaskId: string
  readonly paper: ArchivePaperView
  readonly onOpen: (id: ReportArchiveId, taskId: string) => void
  readonly refresh: () => Promise<unknown>
}

export function useReportArchive(): ReportArchiveModel {
  const chosen = useOpenReportId()
  const openedTaskId = useOpenReportTaskId()
  const phone = usePhoneWidth()
  const tasks = useSession((session) => session.state.tasks)
  const [filter, setFilter] = useState(NO_ARCHIVE_FILTER)
  const [lastOpened, setLastOpened] = useState<ReportArchiveId | "none">("none")
  // 開くたびに取り直す（ほかの画面にいるあいだに保存が増える）。
  const listing = useQuery({
    ...rpc.reportArchive.list.queryOptions({ retry: false }),
    staleTime: 0,
  })
  const list: ArchiveListView = listing.isPending
    ? { kind: "loading" }
    : (listing.data ?? { kind: "unreadable" })
  const rows = list.kind === "listed" ? list.rows : []
  const newest = phone ? undefined : rows.find((row) => row.kind === "readable")
  const openId = chosen === "none" ? (newest?.id ?? "none") : chosen
  const reading = useQuery({
    ...rpc.reportArchive.read.queryOptions({
      input: openId === "none" ? skipToken : { id: openId },
      retry: false,
    }),
    staleTime: 0,
  })
  const paper: ArchivePaperView =
    openId === "none" || reading.isPending
      ? { kind: "none" }
      : (reading.data ?? { kind: "unreadable" })
  const epics = taskEpicTable(tasks)

  return {
    list,
    shown: filterArchive(rows, filter, epics),
    filter,
    setFilter,
    epics,
    phone,
    openId,
    revealId: openId === "none" ? lastOpened : openId,
    openedTaskId,
    paper,
    onOpen: (id, taskId) => {
      setLastOpened(id)
      selectArchivedReport(id, taskId)
    },
    refresh: () => listing.refetch(),
  }
}
