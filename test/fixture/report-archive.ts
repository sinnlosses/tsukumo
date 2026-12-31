// テストが使う、手で書いた架空の保存する最終レポート1件。

import path from "node:path"

import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { createReportArchiveStore } from "../../src/server/report/adapter/report-archive-file.ts"
import type { ReportArchiveCommandPorts } from "../../src/server/report/adapter/report-archive-procedure.ts"
import {
  parseReportArchiveId,
  type ReportArchiveEntry,
  type ReportArchiveId,
} from "../../src/shared/session/report-archive.ts"
import { localEpochMs } from "./local-time.ts"
import { checkedSessionId } from "./session-id.ts"

/** コマンドのルータを組むテストのうち、保存した最終レポートを消さないものが渡す口。呼ばれたら消せないと答える。 */
export const UNUSED_REPORT_ARCHIVE_PORTS = {
  remove: () => Promise.resolve(false),
} satisfies ReportArchiveCommandPorts

/** 保存した1件の ID として通る文字列を検査済みの型にする。通らない文字列を渡したテストの書き間違いは throw で落とす。 */
export function checkedReportArchiveId(value: string): ReportArchiveId {
  const id = parseReportArchiveId(value)
  if (id === undefined) {
    throw new Error(`保存した1件の ID として通らない: ${value}`)
  }
  return id
}

/** 描くものが結論だけの1件。`id` の日時（`YYYY-MM-DD-HHmmss`）が保存した時刻になる。 */
export function reportArchiveEntry(
  id: string,
  overrides: Partial<Omit<ReportArchiveEntry, "id">> = {},
): ReportArchiveEntry {
  const [, date, hours, minutes, seconds] =
    /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})-/.exec(id) ?? []
  return {
    id: checkedReportArchiveId(id),
    at: localEpochMs(`${String(date)}T${String(hours)}:${String(minutes)}:${String(seconds)}`),
    sessionId: checkedSessionId("fictional-session"),
    project: "架空プロジェクト",
    task: { kind: "task", id: "T-1", name: "架空の作業", outcome: "finished", genre: "work" },
    taskIds: ["T-1"],
    conclusion: "架空の結論",
    content: {
      keyFigures: [],
      favor: "",
      checks: [],
      components: [],
      changeSummary: { kind: "none" },
      verification: { kind: "none" },
      unshelvedImages: [],
    },
    timing: { phaseTimes: [], checkRuns: [] },
    images: [],
    closing: { kind: "none" },
    ...overrides,
  }
}

/** 疑似セッションの tsukumo が読む保存先に、渡した分を書く。`home` は `TSUKUMO_HOME`。 */
export async function saveFakeReports(
  home: string,
  entries: readonly ReportArchiveEntry[],
): Promise<void> {
  const store = createReportArchiveStore({
    directory: path.join(home, TSUKUMO_HOME_PLACES.fakeReportArchive),
    reportFailure: (error) => {
      throw error
    },
  })
  for (const entry of entries) {
    await store.put(entry, [])
  }
}
