import { describe, expect, it } from "vitest"

import { sessionListRows } from "../../../../src/browser/features/session-switcher/session-switcher-row.ts"
import type { SessionChoice } from "../../../../src/shared/session/session-choice.ts"
import type { SessionReportSummary } from "../../../../src/shared/session/session-report-index.ts"
import { checkedReportArchiveId } from "../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"

const AT = Temporal.Instant.from("2026-01-15T12:00:00Z").epochMilliseconds
const DAY = 86_400_000

const REPORT_ID = checkedReportArchiveId("2026-01-15-090000-tool-1")

function session(sessionId: string, over: Partial<SessionChoice> = {}): SessionChoice {
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified: AT,
    startedAt: AT,
    heading: "架空の作業",
    worktree: "fictional-tree",
    inCurrentWorktree: true,
    ...over,
  }
}

function report(sessionId: string, over: Partial<SessionReportSummary> = {}): SessionReportSummary {
  return {
    sessionId: checkedSessionId(sessionId),
    standing: "listed",
    lastSavedAt: AT,
    taskIds: ["T-1"],
    lastTaskName: "架空のタスクの題",
    lastReportId: REPORT_ID,
    reportCount: 1,
    ...over,
  }
}

function rowsOf(given: Partial<Parameters<typeof sessionListRows>[0]>) {
  return sessionListRows({
    sessions: [],
    reports: [],
    occupied: new Set(),
    shortIds: new Map(),
    chatMode: false,
    at: AT,
    timeZone: "UTC",
    ...given,
  })
}

function headingOf(given: Partial<Parameters<typeof sessionListRows>[0]>): string | undefined {
  return rowsOf(given)[0]?.heading
}

describe("sessionListRows の題", () => {
  it.each([
    ["題が無い", undefined],
    ["コマンドだけ", "/next-task"],
    ["名前空間つきのコマンドと引数1つ", " /fictional-plugin:next-task T-1 "],
  ])("%s なら、最後のレポートのタスクの題に置き換える", (_name, heading) => {
    expect(headingOf({ sessions: [session("aa-1", { heading })], reports: [report("aa-1")] })).toBe(
      "架空のタスクの題",
    )
  })

  it.each([["架空の付けた題"], ["/next-task T-1 のあとで表も直す"]])(
    "「%s」は置き換えない",
    (heading) => {
      expect(
        headingOf({ sessions: [session("aa-1", { heading })], reports: [report("aa-1")] }),
      ).toBe(heading)
    },
  )

  it("レポートが無ければ、いまのセッションだけ最初のやり取りの題に置き換える", () => {
    const rows = rowsOf({
      sessions: [session("aa-1", { heading: "/next-task" }), session("bb-1", { heading: "/loop" })],
      currentSessionId: checkedSessionId("aa-1"),
      firstTurnTitle: "架空の最初の依頼",
    })

    expect(rows.map((row) => row.heading)).toEqual(["架空の最初の依頼", "/loop"])
  })

  it("最初のやり取りの題もコマンドだけなら元の題を残し、元の題も無ければ「（題なし）」", () => {
    const current = {
      currentSessionId: checkedSessionId("aa-1"),
      firstTurnTitle: "/next-task T-2",
    }

    expect(headingOf({ ...current, sessions: [session("aa-1", { heading: "/next-task" })] })).toBe(
      "/next-task",
    )
    expect(headingOf({ ...current, sessions: [session("aa-1", { heading: undefined })] })).toBe(
      "（題なし）",
    )
  })

  it("置き換えたあとの題が同じ行にだけ、同じ題がある印を付ける", () => {
    const rows = rowsOf({
      sessions: [
        session("aa-1", { heading: "架空のタスクの題" }),
        session("bb-1", { heading: "/next-task" }),
        session("cc-1", { heading: "架空の別の題" }),
      ],
      reports: [report("bb-1")],
    })

    expect(rows.map((row) => row.headingShared)).toEqual([true, true, false])
  })
})

describe("sessionListRows の行", () => {
  it("セッションの行はレポートのタスクの番号を持ち、レポートの無い行は空の並びを持つ", () => {
    const rows = rowsOf({
      sessions: [session("aa-1"), session("bb-1")],
      reports: [report("aa-1", { taskIds: ["T-3", "T-1"] })],
    })

    expect(rows.map((row) => row.taskIds)).toEqual([["T-3", "T-1"], []])
  })

  it("一覧に無いセッションのレポートを、セッションの行のあとに新しい順でレポートだけの行にする", () => {
    const rows = rowsOf({
      sessions: [session("aa-1")],
      reports: [
        report("bb-1", { standing: "unlisted", lastSavedAt: AT - DAY, lastTaskName: "架空の昨日" }),
        report("cc-1", {
          standing: "unlisted",
          lastTaskName: "架空の今日",
          taskIds: ["T-9"],
          reportCount: 2,
        }),
      ],
      shortIds: new Map([["aa-1", "AA"]]),
    })

    expect(rows.map((row) => [row.kind, row.heading])).toEqual([
      ["session", "架空の作業"],
      ["report-only", "架空の今日"],
      ["report-only", "架空の昨日"],
    ])
    expect(rows[1]).toEqual({
      kind: "report-only",
      key: "cc-1",
      shortId: "CC",
      heading: "架空の今日",
      headingShared: false,
      group: "today",
      timeLabel: "12:00",
      taskIds: ["T-9"],
      lastReportId: REPORT_ID,
      reportCount: 2,
    })
    expect(rows[2]).toMatchObject({ group: "yesterday", timeLabel: "12:00" })
  })

  it("レポートだけの行の短縮IDが重なったら3字に伸ばし、セッションの行の短縮IDは変えない", () => {
    const rows = rowsOf({
      sessions: [session("aa1-1")],
      reports: [report("aa2-1", { standing: "unlisted" })],
      shortIds: new Map([["aa1-1", "AA"]]),
    })

    expect(rows.map((row) => row.shortId)).toEqual(["AA", "AA2"])
  })

  it.each([
    ["SDK の一覧にある（別のパックかモードの）セッション", { standing: "listed" }, {}],
    ["いまのセッション", { standing: "unlisted" }, { currentSessionId: checkedSessionId("aa-1") }],
    ["行に出ているセッション", { standing: "unlisted" }, { sessions: [session("aa-1")] }],
    ["雑談のあいだ", { standing: "unlisted" }, { chatMode: true }],
  ] as const)("%s は、レポートだけの行にしない", (_name, over, given) => {
    const rows = rowsOf({ reports: [report("aa-1", over)], ...given })

    expect(rows.filter((row) => row.kind === "report-only")).toEqual([])
  })
})
