// 見直しの画面のテストが共有する、架空の保存物と描画の口。

import { render } from "@testing-library/react"

import { ReportArchive } from "../../../../../src/browser/components/page/report-archive/report-archive.tsx"
import type {
  ArchivedReport,
  ArchivedReportListing,
  ArchivedReportRow,
  ReportArchiveId,
} from "../../../../../src/shared/session/report-archive.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import { reportArchiveEntry } from "../../../../fixture/report-archive.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../query-client.tsx"
import { rpcError, rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession } from "../../../session-store.ts"

export function archivedReport(
  id: string,
  overrides: Parameters<typeof reportArchiveEntry>[1] = {},
): ArchivedReport {
  return { ...reportArchiveEntry(id, overrides), droppedCount: 0 }
}

export function readableRow(report: ArchivedReport): ArchivedReportRow {
  return {
    kind: "readable",
    id: report.id,
    at: report.at,
    sessionId: report.sessionId,
    project: report.project,
    task: report.task,
    taskIds: report.taskIds,
    conclusion: report.conclusion,
  }
}

type PageSetup = {
  readonly reports: readonly ArchivedReport[]
  /** 一覧の行。省くと `reports` をそのまま並べる。 */
  readonly rows?: readonly ArchivedReportRow[]
  /** 指すと、一覧の応答を行の代わりにこれにする。 */
  readonly listing?: Extract<ArchivedReportListing, { readonly kind: "unreadable" }>
  readonly session?: Partial<SessionState>
  readonly commands?: CommandSpy
  readonly hash?: string
}

/** 画面を描き、差し替えた fetch を返す（`restore` は呼ぶ側の後始末）。消した1件は一覧から抜ける。 */
export function renderArchivePage(setup: PageSetup): RpcFetchStub {
  const removed = new Set<ReportArchiveId>()
  const rows = setup.rows ?? setup.reports.map(readableRow)
  const stub = stubRpcFetch((call) => {
    if (call.procedure === "reportArchive/list") {
      return rpcOutput(
        setup.listing ?? { kind: "listed", rows: rows.filter((row) => !removed.has(row.id)) },
      )
    }
    if (call.procedure === "reportArchive/read") {
      const report = setup.reports.find(
        (candidate) => JSON.stringify(call.input) === JSON.stringify({ id: candidate.id }),
      )
      return rpcOutput(report === undefined ? { kind: "missing" } : { kind: "found", report })
    }
    return rpcError(503, "UNAVAILABLE")
  })
  putSession({ ...INITIAL_SESSION_STATE, ...setup.session }, async (command) => {
    await setup.commands?.(command)
    const target = rows.find((row) => row.id === command["id"])
    if (command.procedure === "reportArchive.remove" && target !== undefined) {
      removed.add(target.id)
    }
  })
  window.location.hash = setup.hash ?? "#report"
  const Wrapper = queryClientWrapper(createTestQueryClient())
  render(
    <Wrapper>
      <ReportArchive
        renderSheet={(task, body) => <section aria-label={task.id}>{body}</section>}
        renderSpeech={(text, speakerName) => (
          <p>
            {speakerName}: {text}
          </p>
        )}
      />
    </Wrapper>,
  )
  return stub
}
