// 保存した最終レポートの手続き。形は `reportArchiveContract`（一覧・1件）と `reportArchiveCommandContract`（削除）。

import { implement } from "@orpc/server"

import {
  reportArchiveCommandContract,
  reportArchiveContract,
} from "../../../shared/contract/report-archive.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import type { ReportArchiveStore } from "./report-archive-file.ts"

/** 読み取りの手続きが使う関数（中身は配線が渡す）。 */
export type ReportArchiveProcedurePorts = {
  readonly listArchivedReports: ReportArchiveStore["list"]
  readonly readArchivedReport: ReportArchiveStore["read"]
}

export function reportArchiveProcedure(ports: ReportArchiveProcedurePorts) {
  const procedure = implement(reportArchiveContract)
  return procedure.router({
    list: procedure.list.handler(() => ports.listArchivedReports()),
    read: procedure.read.handler(({ input }) => ports.readArchivedReport(input.id)),
  })
}

export type ReportArchiveCommandPorts = Pick<ReportArchiveStore, "remove">

export function reportArchiveCommandProcedure(ports: ReportArchiveCommandPorts) {
  const procedure = implement(reportArchiveCommandContract)
  return procedure.router({
    remove: procedure.remove.handler(async ({ input, errors }) => {
      if (!(await ports.remove(input.id))) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.reportArchiveRemoveFailed } })
      }
    }),
  })
}
