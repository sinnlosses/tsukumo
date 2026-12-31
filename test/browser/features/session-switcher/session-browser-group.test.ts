import { describe, expect, it } from "vitest"

import {
  browserGroups,
  type SessionBrowserFilter,
} from "../../../../src/browser/features/session-switcher/session-browser-group.ts"
import type { SessionListRow } from "../../../../src/browser/features/session-switcher/session-switcher-row.ts"
import { checkedReportArchiveId } from "../../../fixture/report-archive.ts"
import { sessionSwitcherRow } from "../../session-switcher-row.ts"

const REPORT_ONLY: SessionListRow = {
  kind: "report-only",
  key: "ee-1",
  shortId: "EE",
  heading: "架空のレポートだけの行",
  updatedAt: 35,
  group: "earlier",
  dayLabel: "1/9",
  timeLabel: "1/9 10:00",
  clockLabel: "10:00",
  taskIds: ["T-2"],
  leadTaskName: "架空の二番の今の題",
  lastReportId: checkedReportArchiveId("2026-01-09-100000-tool-1"),
  reportCount: 1,
}

/** 届く順は新しい順でない。 */
const ROWS: readonly SessionListRow[] = [
  sessionSwitcherRow("cc-1", {
    updatedAt: 30,
    dayLabel: "昨日",
    taskIds: ["T-2", "T-1"],
    leadTaskName: "架空の二番の前の題",
    worktree: "fictional-other",
    inCurrentWorktree: false,
  }),
  sessionSwitcherRow("aa-1", { updatedAt: 50 }),
  sessionSwitcherRow("bb-1", { updatedAt: 40, taskIds: ["T-1"], leadTaskName: "架空の一番" }),
  sessionSwitcherRow("dd-1", { updatedAt: 20, dayLabel: "昨日" }),
  REPORT_ONLY,
]

const NO_FILTER: SessionBrowserFilter = { axis: "day", scope: "all", query: "" }

function shapeOf(filter: Partial<SessionBrowserFilter>) {
  const { groups, rows, matchCount } = browserGroups(ROWS, { ...NO_FILTER, ...filter }, 100)
  expect(groups.flatMap((group) => group.rows)).toEqual(rows)
  expect(rows).toHaveLength(matchCount)
  return groups.map(({ label, count, rows: members }) => {
    expect(count).toBe(members.length)
    return [label, members.map((row) => row.shortId)]
  })
}

function numbered(count: number, heading: (index: number) => string): readonly SessionListRow[] {
  return Array.from({ length: count }, (_, index) =>
    sessionSwitcherRow(`${String(index)}-1`, { updatedAt: -index, heading: heading(index) }),
  )
}

function sharedHeadings(
  rows: readonly SessionListRow[],
  filter: Partial<SessionBrowserFilter>,
  limit = 100,
) {
  return browserGroups(rows, { ...NO_FILTER, ...filter }, limit)
    .rows.filter((row) => row.headingShared)
    .map((row) => row.shortId)
}

describe("browserGroups の軸と範囲", () => {
  it.each([
    [
      "日付",
      "すべて",
      { axis: "day", scope: "all" },
      [
        ["今日", ["AA", "BB"]],
        ["1/9", ["EE"]],
        ["昨日", ["CC", "DD"]],
      ],
    ],
    [
      "日付",
      "この作業ツリー",
      { axis: "day", scope: "here" },
      [
        ["今日", ["AA", "BB"]],
        ["昨日", ["DD"]],
      ],
    ],
    [
      "作業ツリー",
      "すべて",
      { axis: "worktree", scope: "all" },
      [
        ["fictional-tree", ["AA", "BB", "DD"]],
        ["fictional-other", ["CC"]],
        ["作業ツリーの記録なし", ["EE"]],
      ],
    ],
    [
      "作業ツリー",
      "この作業ツリー",
      { axis: "worktree", scope: "here" },
      [["fictional-tree", ["AA", "BB", "DD"]]],
    ],
    [
      "タスク",
      "すべて",
      { axis: "task", scope: "all" },
      [
        ["T-1 架空の一番", ["BB"]],
        ["T-2 架空の二番の今の題", ["EE", "CC"]],
        ["タスクなし", ["AA", "DD"]],
      ],
    ],
    [
      "タスク",
      "この作業ツリー",
      { axis: "task", scope: "here" },
      [
        ["T-1 架空の一番", ["BB"]],
        ["タスクなし", ["AA", "DD"]],
      ],
    ],
  ] as const)("%s × %s", (_axis, _scope, filter, expected) => {
    expect(shapeOf(filter)).toEqual(expected)
  })
})

describe("browserGroups の描く件数", () => {
  const rows = numbered(150, (index) => (index === 120 ? "架空の奥の作業" : "架空の作業"))

  it("上限までを描き、群の件数は切る前の数を出す", () => {
    const view = browserGroups(rows, NO_FILTER, 100)

    expect(view.rows).toHaveLength(100)
    expect(view.matchCount).toBe(150)
    expect(view.remainingCount).toBe(50)
    expect(view.groups.map((group) => group.count)).toEqual([150])
  })

  it("探す語は、上限の外で描いていない行にも当たる", () => {
    const view = browserGroups(rows, { ...NO_FILTER, query: "奥の" }, 100)

    expect(view.rows.map((row) => row.heading)).toEqual(["架空の奥の作業"])
    expect(view.remainingCount).toBe(0)
  })
})

describe("browserGroups の、同じ題がある印", () => {
  const SAME = [
    sessionSwitcherRow("aa-1", { updatedAt: 3, heading: "架空の同じ題" }),
    sessionSwitcherRow("bb-1", { updatedAt: 2, heading: "架空の別の題" }),
    sessionSwitcherRow("cc-1", {
      updatedAt: 1,
      heading: "架空の同じ題",
      worktree: "fictional-other",
      inCurrentWorktree: false,
    }),
  ]

  it("同じ題の行が両方とも描かれていれば、両方に付く", () => {
    expect(sharedHeadings(SAME, {})).toEqual(["AA", "CC"])
  })

  it.each([
    ["範囲", { scope: "here" }, 100],
    ["探す語", { query: "fictional-tree" }, 100],
    ["描く件数の上限", {}, 2],
  ] as const)("相手の行が%sで外れていれば、付かない", (_name, filter, limit) => {
    expect(sharedHeadings(SAME, filter, limit)).toEqual([])
  })
})
