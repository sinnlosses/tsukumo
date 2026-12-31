import { describe, expect, it } from "vitest"

import type {
  ArchivedReportRow,
  ReportArchiveEntry,
} from "../../../src/shared/session/report-archive.ts"
import { sessionReportIndex } from "../../../src/shared/session/session-report-index.ts"
import { reportArchiveEntry } from "../../fixture/report-archive.ts"
import { checkedSessionId } from "../../fixture/session-id.ts"

const PROJECT = "架空プロジェクト"
const FIRST = checkedSessionId("session-1")
const SECOND = checkedSessionId("session-2")

describe("sessionReportIndex", () => {
  it("同じセッションのレポートを1件にまとめ、最後のレポートの題・ID・時刻と、新しい順に重なりを除いたタスクの番号を持つ", () => {
    const oldest = row("2026-12-01-090000-tool-1", { taskIds: ["T-1", "T-2"] })
    const newest = row("2026-12-03-090000-tool-3", {
      task: task("T-3", "架空の最後の作業"),
      taskIds: ["T-3", "T-1"],
    })

    expect(sessionReportIndex([oldest, newest], PROJECT, () => true)).toEqual([
      {
        sessionId: FIRST,
        standing: "listed",
        lastSavedAt: newest.at,
        taskIds: ["T-3", "T-1", "T-2"],
        lastTaskName: "架空の最後の作業",
        lastReportId: newest.id,
        reportCount: 2,
      },
    ])
  })

  it("最後に保存した時刻の新しいセッションから並べ、一覧にあるかを1件ごとに持つ", () => {
    const rows = [
      row("2026-12-01-090000-tool-1", { sessionId: FIRST }),
      row("2026-12-02-090000-tool-2", { sessionId: SECOND }),
    ]

    expect(
      sessionReportIndex(rows, PROJECT, (sessionId) => sessionId === FIRST).map(
        ({ sessionId, standing }) => ({ sessionId, standing }),
      ),
    ).toEqual([
      { sessionId: SECOND, standing: "unlisted" },
      { sessionId: FIRST, standing: "listed" },
    ])
  })

  it("ほかのリポジトリのレポートと、読めない1件を数えない", () => {
    const rows: readonly ArchivedReportRow[] = [
      row("2026-12-01-090000-tool-1", { project: "別の架空プロジェクト" }),
      { kind: "unreadable", id: row("2026-12-02-090000-tool-2").id },
    ]

    expect(sessionReportIndex(rows, PROJECT, () => true)).toEqual([])
  })
})

function row(
  id: string,
  overrides: Partial<Omit<ReportArchiveEntry, "id">> = {},
): Extract<ArchivedReportRow, { readonly kind: "readable" }> {
  const entry = reportArchiveEntry(id, { sessionId: FIRST, project: PROJECT, ...overrides })
  return {
    kind: "readable",
    id: entry.id,
    at: entry.at,
    sessionId: entry.sessionId,
    project: entry.project,
    task: entry.task,
    taskIds: entry.taskIds,
    conclusion: entry.conclusion,
  }
}

function task(id: string, name: string): ReportArchiveEntry["task"] {
  return { kind: "task", id, name, outcome: "finished", genre: "work" }
}
