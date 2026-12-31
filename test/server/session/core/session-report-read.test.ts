import { describe, expect, it } from "vitest"

import {
  createSessionReportRead,
  type SessionReportReadPorts,
} from "../../../../src/server/session/core/session-report-read.ts"
import type { ArchivedReportListing } from "../../../../src/shared/session/report-archive.ts"
import type { SessionChoice } from "../../../../src/shared/session/session-choice.ts"
import { CHAT_MODE_EVENT, createFakeSession } from "../../../fixture/command-router.ts"
import { reportArchiveEntry } from "../../../fixture/report-archive.ts"
import { CHARACTER_EVENT } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"

const PROJECT = "架空プロジェクト"

const CHOICES: readonly SessionChoice[] = [
  {
    markNumber: 1,
    sessionId: checkedSessionId("started-later"),
    lastModified: 2_000,
    startedAt: 1_500,
    heading: "架空の見出し",
    worktree: "fictional-tree",
    inCurrentWorktree: true,
  },
]

const LISTING: ArchivedReportListing = {
  kind: "listed",
  rows: ["session-1", "session-2"].map((sessionId, index) => ({
    kind: "readable",
    ...reportArchiveEntry(`2026-12-0${String(index + 1)}-090000-tool-${String(index)}`, {
      sessionId: checkedSessionId(sessionId),
      project: PROJECT,
    }),
  })),
}

describe("createSessionReportRead", () => {
  it("読み直した一覧を採ったら、頼まれたときのパックとモードの一覧を current 無しで流す", async () => {
    const { read, emitted, asked, observe } = startRead({ refresh: "refreshed" })
    observe(CHARACTER_EVENT)
    observe(CHAT_MODE_EVENT)

    await read()

    expect(asked).toEqual([{ pack: "fictional", chat: true }])
    expect(emitted).toEqual([{ kind: "sessions-changed", sessions: CHOICES }])
    expect(emitted[0]).not.toHaveProperty("current")
  })

  it("持っている一覧のままなら、一覧を流さない", async () => {
    const { read, emitted, observe } = startRead({ refresh: "kept" })
    observe(CHARACTER_EVENT)

    await read()

    expect(emitted).toEqual([])
  })

  it("パックがまだ届いていない間は、一覧を流さずに索引を返す", async () => {
    const { read, emitted } = startRead({ refresh: "refreshed" })

    expect(await read()).toMatchObject({ kind: "listed", reports: [{}, {}] })
    expect(emitted).toEqual([])
  })

  it("一覧のIDと照合し、無いセッションの分だけを unlisted にする", async () => {
    const { read } = startRead({
      listedIds: { kind: "read", ids: new Set([checkedSessionId("session-1")]) },
    })

    expect(await standingsOf(read)).toEqual({ "session-1": "listed", "session-2": "unlisted" })
  })

  it("一覧を一度も読めていなければ、全件を listed とみなす", async () => {
    const { read } = startRead({ listedIds: { kind: "unread" } })

    expect(await standingsOf(read)).toEqual({ "session-1": "listed", "session-2": "listed" })
  })

  it("保存先を読めなければ unreadable を返し、読み直した一覧は流す", async () => {
    const { read, emitted, observe } = startRead({
      refresh: "refreshed",
      listing: { kind: "unreadable" },
    })
    observe(CHARACTER_EVENT)

    expect(await read()).toEqual({ kind: "unreadable" })
    expect(emitted).toHaveLength(1)
  })
})

function startRead(
  given: {
    readonly refresh?: Awaited<ReturnType<SessionReportReadPorts["refreshSessions"]>>
    readonly listing?: ArchivedReportListing
    readonly listedIds?: Awaited<ReturnType<SessionReportReadPorts["listedIds"]>>
  } = {},
) {
  const { session, emitted, observe } = createFakeSession()
  const asked: { readonly pack: string; readonly chat: boolean }[] = []
  const read = createSessionReportRead({
    session,
    listArchivedReports: () => Promise.resolve(given.listing ?? LISTING),
    project: PROJECT,
    refreshSessions: () => Promise.resolve(given.refresh ?? "kept"),
    listSessions: (pack, chat) => {
      asked.push({ pack, chat })
      return Promise.resolve(CHOICES)
    },
    listedIds: () => Promise.resolve(given.listedIds ?? { kind: "unread" }),
  })
  return { read, emitted, asked, observe }
}

async function standingsOf(
  read: ReturnType<typeof createSessionReportRead>,
): Promise<Readonly<Record<string, string>>> {
  const listing = await read()
  return listing.kind === "listed"
    ? Object.fromEntries(listing.reports.map((report) => [report.sessionId, report.standing]))
    : {}
}
