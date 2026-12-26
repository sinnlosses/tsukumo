import { createRouterClient } from "@orpc/server"
import { describe, expect, it } from "vitest"

import {
  reportArchiveCommandProcedure,
  reportArchiveProcedure,
} from "../../../../src/server/report/adapter/report-archive-procedure.ts"
import { FRAME_ERROR_REASON } from "../../../../src/shared/frame-error-reason.ts"
import type { ReportArchiveId } from "../../../../src/shared/session/report-archive.ts"
import { reportArchiveEntry } from "../../../fixture/report-archive.ts"

// 保存した1件はすべて架空。保存先の読み書きは `createReportArchiveStore` のテストが確かめる。

const ENTRY = reportArchiveEntry("2026-01-02-030405-toolu_1")
const MALFORMED_ID = "2026-01-02-030405-../../x"

function readClient(asked: string[] = []) {
  return createRouterClient(
    reportArchiveProcedure({
      listArchivedReports: () => Promise.resolve({ kind: "unreadable" }),
      readArchivedReport: (id) => {
        asked.push(id)
        return Promise.resolve({ kind: "found", report: { ...ENTRY, droppedCount: 2 } })
      },
    }),
  )
}

function removeClient(remove: (id: ReportArchiveId) => Promise<boolean>) {
  return createRouterClient(reportArchiveCommandProcedure({ remove }))
}

describe("reportArchiveProcedure", () => {
  it("保存先を読めない一覧は、失敗のエラーにせず決まった語で返す", async () => {
    expect(await readClient().list()).toEqual({ kind: "unreadable" })
  })

  it("1件を ID で読んで返す", async () => {
    const asked: string[] = []

    expect(await readClient(asked).read({ id: ENTRY.id })).toEqual({
      kind: "found",
      report: { ...ENTRY, droppedCount: 2 },
    })
    expect(asked).toEqual([ENTRY.id])
  })

  it("ID の形に合わない文字列は、保存先を読まずに断る", async () => {
    const asked: string[] = []

    await expect(readClient(asked).read({ id: MALFORMED_ID })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    })
    expect(asked).toEqual([])
  })
})

describe("reportArchiveCommandProcedure", () => {
  it("消せたら何も返さない", async () => {
    const asked: string[] = []
    const client = removeClient((id) => {
      asked.push(id)
      return Promise.resolve(true)
    })

    expect(await client.remove({ id: ENTRY.id })).toBeUndefined()
    expect(asked).toEqual([ENTRY.id])
  })

  it("消せなければ理由の定型文で断る", async () => {
    const client = removeClient(() => Promise.resolve(false))

    await expect(client.remove({ id: ENTRY.id })).rejects.toMatchObject({
      code: "REFUSED",
      data: { reason: FRAME_ERROR_REASON.reportArchiveRemoveFailed },
    })
  })

  it("ID の形に合わない文字列は、消しに行かずに断る", async () => {
    const asked: string[] = []
    const client = removeClient((id) => {
      asked.push(id)
      return Promise.resolve(true)
    })

    await expect(client.remove({ id: MALFORMED_ID })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    })
    expect(asked).toEqual([])
  })
})
