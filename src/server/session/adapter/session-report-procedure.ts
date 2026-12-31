// セッションごとの最終レポートの索引の手続き。形は `sessionReportContract`。

import { implement } from "@orpc/server"

import { sessionReportContract } from "../../../shared/contract/session-report.ts"
import type { SessionReportListing } from "../../../shared/session/session-report-index.ts"

export type SessionReportProcedurePorts = {
  readonly listSessionReports: () => Promise<SessionReportListing>
}

export function sessionReportProcedure(ports: SessionReportProcedurePorts) {
  const procedure = implement(sessionReportContract)
  return procedure.router({
    list: procedure.list.handler(() => ports.listSessionReports()),
  })
}
