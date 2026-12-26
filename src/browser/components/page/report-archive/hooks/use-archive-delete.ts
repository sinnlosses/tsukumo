// 1件を消す。開いていた1件を消したら、次の読める行（無ければ前）を開く。

import { useState } from "react"

import type {
  ArchivedReportRow,
  ReportArchiveId,
} from "../../../../../shared/session/report-archive.ts"
import { clearArchivedReport, selectArchivedReport } from "../../../../stores/screen.tsx"
import { useSession } from "../../../../stores/session.ts"

export type ArchiveDeleteModel = {
  /** 確かめを出している行。 */
  readonly target?: ArchivedReportRow
  /** 消すのに失敗した1件。 */
  readonly failedId?: ReportArchiveId
  readonly ask: (row: ArchivedReportRow) => void
  readonly close: () => void
  readonly confirm: () => void
}

export function useArchiveDelete(props: {
  readonly shown: readonly ArchivedReportRow[]
  readonly openId: ReportArchiveId | "none"
  readonly refresh: () => Promise<unknown>
}): ArchiveDeleteModel {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [target, setTarget] = useState<ArchivedReportRow>()
  const [failedId, setFailedId] = useState<ReportArchiveId>()

  const remove = async (row: ArchivedReportRow): Promise<void> => {
    const next = neighborOf(props.shown, row.id)
    const result = await dispatchAwaited((client) => client.reportArchive.remove({ id: row.id }))
    if (result.kind !== "ok") {
      setFailedId(row.id)
      return
    }
    await props.refresh()
    if (row.id !== props.openId) {
      return
    }
    if (next === "none") {
      clearArchivedReport()
    } else {
      selectArchivedReport(next, "")
    }
  }

  return {
    target,
    ...(failedId === undefined ? {} : { failedId }),
    ask: (row) => {
      setFailedId(undefined)
      setTarget(row)
    },
    close: () => setTarget(undefined),
    confirm: () => {
      if (target !== undefined) {
        setTarget(undefined)
        void remove(target)
      }
    },
  }
}

function neighborOf(
  rows: readonly ArchivedReportRow[],
  id: ReportArchiveId,
): ReportArchiveId | "none" {
  const index = rows.findIndex((row) => row.id === id)
  const readable = (row: ArchivedReportRow): boolean => row.kind === "readable" && row.id !== id
  const next = rows.slice(index + 1).find(readable) ?? rows.slice(0, index).findLast(readable)
  return next?.id ?? "none"
}
