import { describe, expect, it } from "vitest"

import type { ReportCheck } from "../../../src/shared/report/report-check.ts"
import { type ReportTiming, reportTimingOf } from "../../../src/shared/session/report-timing.ts"
import type { SessionRecord } from "../../../src/shared/session/session-record.ts"
import {
  finishedToolStatus,
  reportRecord,
  requestRecord,
  toolRecord,
  workPlanRecord,
} from "../../fixture/session-record.ts"

const UNRUN = { runs: 0, duration: { kind: "unknown" } } as const

const bash = (command: string, startedAt: number, finishedAt: number): SessionRecord =>
  toolRecord({
    input: { command },
    startedAt: { kind: "stamped", at: startedAt },
    status: finishedToolStatus({ finishedAt: { kind: "stamped", at: finishedAt } }),
  })

const checked = (...commands: readonly string[]): readonly ReportCheck[] =>
  commands.map((command) => ({
    status: "ok",
    label: "架空の検査",
    figure: "",
    command,
    detail: "",
    howToVerify: "",
  }))

function reportOf(
  checks: readonly ReportCheck[],
): Extract<SessionRecord, { readonly kind: "report" }> {
  const record = reportRecord("架空の結論", { checks })
  if (record.kind !== "report") {
    throw new Error("report の記録でない")
  }
  return { ...record, time: { kind: "stamped", at: 20_000 } }
}

function timingAfter(
  before: readonly SessionRecord[],
  checks: readonly ReportCheck[],
  after: readonly SessionRecord[] = [],
): ReportTiming {
  const report = reportOf(checks)
  return reportTimingOf([...before, report, ...after], report)
}

describe("reportTimingOf", () => {
  it("報告より後の記録は数えない", () => {
    const { checkRuns } = timingAfter(
      [requestRecord(), bash("架空の検査A", 1_000, 2_000)],
      checked("架空の検査A"),
      [bash("架空の検査A", 21_000, 29_000)],
    )

    expect(checkRuns).toEqual([{ runs: 1, duration: { kind: "known", milliseconds: 1_000 } }])
  })

  it("検証の回数と所要は checks と同じ添字に並び、同じコマンドを2回打ったら最後の1回の所要になる", () => {
    const { checkRuns } = timingAfter(
      [
        requestRecord(),
        bash("架空の検査A", 1_000, 2_000),
        bash("架空の検査B", 2_000, 5_000),
        bash("架空の検査A", 5_000, 9_000),
      ],
      checked("架空の検査B", "架空の検査A"),
    )

    expect(checkRuns).toEqual([
      { runs: 1, duration: { kind: "known", milliseconds: 3_000 } },
      { runs: 2, duration: { kind: "known", milliseconds: 4_000 } },
    ])
  })

  it("打っていないコマンドと、空白だけのコマンドは 0 回・不明", () => {
    const { checkRuns } = timingAfter(
      [requestRecord(), bash("", 1_000, 2_000), bash("  ", 1_000, 2_000)],
      checked("架空の未実行", "", "  "),
    )

    expect(checkRuns).toEqual([UNRUN, UNRUN, UNRUN])
  })

  it("前の依頼で打った Bash は数えない", () => {
    const { checkRuns } = timingAfter(
      [requestRecord(), bash("架空の検査A", 1_000, 2_000), requestRecord({ turnId: 1 })],
      checked("架空の検査A"),
    )

    expect(checkRuns).toEqual([UNRUN])
  })

  it("時刻が分からない Bash は、回数だけを数えて所要は不明", () => {
    const { checkRuns } = timingAfter(
      [
        requestRecord(),
        toolRecord({
          input: { command: "架空の検査A" },
          startedAt: { kind: "restored" },
          status: finishedToolStatus(),
        }),
      ],
      checked("架空の検査A"),
    )

    expect(checkRuns).toEqual([{ runs: 1, duration: { kind: "unknown" } }])
  })

  it("フェーズごとの所要は、最後のフェーズを report の時刻で閉じる", () => {
    const { phaseTimes } = timingAfter(
      [
        requestRecord(),
        workPlanRecord({ time: { kind: "stamped", at: 1_000 } }),
        workPlanRecord({ current: 1, time: { kind: "stamped", at: 11_000 } }),
      ],
      [],
    )

    expect(phaseTimes).toMatchObject([
      { label: "1/2 架空のフェーズA", duration: { kind: "known", milliseconds: 10_000 } },
      { label: "2/2 架空のフェーズB", duration: { kind: "known", milliseconds: 9_000 } },
    ])
  })
})
