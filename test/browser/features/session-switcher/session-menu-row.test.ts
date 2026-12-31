import { describe, expect, it } from "vitest"

import {
  sessionMenuView,
  withCurrentSession,
} from "../../../../src/browser/features/session-switcher/session-menu-row.ts"
import type { SessionListRow } from "../../../../src/browser/features/session-switcher/session-switcher-row.ts"
import { checkedReportArchiveId } from "../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { sessionSwitcherRow } from "../../session-switcher-row.ts"

const REPORT_ONLY: SessionListRow = {
  kind: "report-only",
  key: "ee-1",
  shortId: "EE",
  heading: "架空のレポートだけの行",
  updatedAt: 100,
  group: "today",
  dayLabel: "今日",
  timeLabel: "10:00",
  clockLabel: "10:00",
  taskIds: ["T-2"],
  leadTaskName: "架空の二番の題",
  lastReportId: checkedReportArchiveId("2026-01-15-100000-tool-1"),
  reportCount: 1,
}

const pin = (pinnedAt: number) => ({ pinnedAt, expiresAt: 1_000_000 })
const ELSEWHERE = { inCurrentWorktree: false, worktree: "fictional-other" }

const ROWS: readonly SessionListRow[] = [
  sessionSwitcherRow("a1-1", { heading: "今日の古いほう", updatedAt: 60 }),
  sessionSwitcherRow("a2-1", { heading: "今日の新しいほう", updatedAt: 70 }),
  sessionSwitcherRow("b1-1", { heading: "昨日", updatedAt: 50, group: "yesterday" }),
  sessionSwitcherRow("c1-1", { heading: "おととい", updatedAt: 40, group: "earlier" }),
  sessionSwitcherRow("d1-1", { heading: "先に挿した", updatedAt: 65, pin: pin(1) }),
  sessionSwitcherRow("d2-1", {
    heading: "後に挿した",
    updatedAt: 30,
    group: "earlier",
    pin: pin(2),
  }),
  sessionSwitcherRow("f1-1", { ...ELSEWHERE, heading: "よその今日", updatedAt: 80 }),
  sessionSwitcherRow("f2-1", { ...ELSEWHERE, heading: "よその昨日", group: "yesterday" }),
  sessionSwitcherRow("f3-1", {
    ...ELSEWHERE,
    heading: "よそのピン",
    group: "earlier",
    pin: pin(3),
  }),
  sessionSwitcherRow("99-1", { heading: "いまの作業", updatedAt: 90, current: true, pin: pin(4) }),
  REPORT_ONLY,
]

function shapeOf(rows: readonly SessionListRow[], query = "") {
  const view = sessionMenuView(rows, query)
  expect(view.groups.flatMap((group) => group.rows)).toEqual(view.rows)
  return view.groups.map(({ label, rows: members }) => [label, members.map((row) => row.shortId)])
}

const STARTED = { shortId: "77", title: "架空の始めたばかりの題", openedAt: 95 }

describe("withCurrentSession", () => {
  it("一覧に無いいまのセッションの行を先頭に補う", () => {
    const rows = withCurrentSession([sessionSwitcherRow("a1-1")], {
      ...STARTED,
      sessionId: checkedSessionId("77-1"),
    })

    expect(rows.map((row) => row.shortId)).toEqual(["77", "A1"])
    expect(rows[0]).toMatchObject({ heading: STARTED.title, current: true })
  })

  it("一覧にあれば補わず、見出しを渡した題にそろえる", () => {
    const rows = withCurrentSession(ROWS, { ...STARTED, sessionId: checkedSessionId("99-1") })

    expect(rows).toHaveLength(ROWS.length)
    expect(rows.find((row) => row.shortId === "99")?.heading).toBe(STARTED.title)
  })
})

describe("sessionMenuView", () => {
  it("語が無いとき、いま・ピン留め・今日・昨日・ほかの作業ツリーの今日の順に、どの行も1回だけ並べる", () => {
    expect(shapeOf(ROWS)).toEqual([
      ["いま", ["99"]],
      ["ピン留め", ["D2", "D1"]],
      ["今日", ["A2", "A1"]],
      ["昨日", ["B1"]],
      ["ほかの作業ツリーの今日", ["F1"]],
    ])
  })

  it("並べなかった行の数を返す（レポートだけの行も数える）", () => {
    expect(sessionMenuView(ROWS, "").restCount).toBe(4)
  })

  it("語があるとき、並べていなかった行も含めた全部から探し、日付の群で並べる", () => {
    expect(shapeOf(ROWS, "よそ").flatMap(([, ids]) => ids)).toEqual(["F1", "F2", "F3"])
    expect(shapeOf(ROWS, "レポートだけ")).toEqual([["今日", ["EE"]]])
    expect(sessionMenuView(ROWS, "よそ").restCount).toBe(0)
  })

  it("同じ題の印は、並べた行の中だけで数える", () => {
    const rows = [
      sessionSwitcherRow("a1-1", { heading: "同じ題" }),
      sessionSwitcherRow("c1-1", { heading: "同じ題", group: "earlier" }),
    ]

    expect(sessionMenuView(rows, "").rows.map((row) => row.headingShared)).toEqual([false])
    expect(sessionMenuView(rows, "同じ").rows.map((row) => row.headingShared)).toEqual([true, true])
  })
})
