import { describe, expect, it } from "vitest"

import { sessionOutline } from "../../../../../../../../src/browser/components/page/conversation/components/report-outline/domain/session-outline-row.ts"
import type { SessionSwitcherRow } from "../../../../../../../../src/browser/features/session-switcher/session-switcher-row.ts"
import { checkedSessionId } from "../../../../../../../fixture/session-id.ts"

const AT = Temporal.Instant.from("2026-01-15T01:00:00Z").epochMilliseconds
const DAY = 86_400_000

function row(
  over: Partial<Omit<SessionSwitcherRow, "sessionId">> & { readonly sessionId: string },
): SessionSwitcherRow {
  return {
    kind: "session",
    shortId: "",
    heading: "架空の見出し",
    headingShared: false,
    group: "today",
    timeLabel: "10:00",
    rangeLabel: "",
    taskIds: [],
    current: false,
    worktree: "fictional-tree",
    inCurrentWorktree: true,
    occupiedElsewhere: false,
    ...over,
    sessionId: checkedSessionId(over.sessionId),
  }
}

function pinnedRow(
  sessionId: string,
  {
    pinnedAt,
    daysLeft,
    ...over
  }: Partial<Omit<SessionSwitcherRow, "sessionId" | "pin">> & {
    readonly pinnedAt: number
    readonly daysLeft: number
  },
): SessionSwitcherRow {
  return row({ sessionId, ...over, pin: { pinnedAt, expiresAt: AT + daysLeft * DAY } })
}

function headingsBySection(
  sections: ReturnType<typeof sessionOutline>["sections"],
): readonly (readonly [string, readonly string[]])[] {
  return sections.map((section) => [section.group, section.rows.map((r) => r.heading)] as const)
}

describe("sessionOutline", () => {
  it("一覧に無いいまのセッションを、今日の先頭に最初の依頼の題で出して数える", () => {
    const { sections, count } = sessionOutline({
      rows: [row({ sessionId: "aa00-0001" }), row({ sessionId: "bb00-0001", group: "yesterday" })],
      currentSessionId: checkedSessionId("fa00-0001"),
      firstTurnTitle: "架空の依頼",
      at: AT,
    })

    expect(headingsBySection(sections)).toEqual([
      ["today", ["架空の依頼", "架空の見出し"]],
      ["yesterday", ["架空の見出し"]],
    ])
    expect(sections[0]?.rows[0]?.timeLabel).toBe("いま")
    expect(count).toBe(3)
  })

  it("一覧にあるいまのセッションは重ねず、その見出しで先頭に出す。ID が無いあいだは押せない行になる", () => {
    const listed = sessionOutline({
      rows: [row({ sessionId: "aa00-0001", current: true, heading: "架空の一覧の見出し" })],
      currentSessionId: checkedSessionId("aa00-0001"),
      currentHeading: "架空の一覧の見出し",
      firstTurnTitle: "架空の依頼",
      at: AT,
    })
    expect(listed.count).toBe(1)
    expect(listed.sections[0]?.rows[0]?.heading).toBe("架空の一覧の見出し")

    const starting = sessionOutline({ rows: [], at: AT })
    expect(starting.sections[0]?.rows[0]?.sessionId).toBeUndefined()
    expect(starting.sections[0]?.rows[0]?.heading).toBe("（題なし）")
  })

  it("一覧に載ったいまのセッションに見出しがまだ無いときは、最初の依頼の題で出す", () => {
    const { sections, detailRows } = sessionOutline({
      rows: [row({ sessionId: "aa00-0001", current: true, heading: "（題なし）" })],
      currentSessionId: checkedSessionId("aa00-0001"),
      firstTurnTitle: "架空の依頼",
      at: AT,
    })

    expect(sections[0]?.rows[0]?.heading).toBe("架空の依頼")
    expect(detailRows[0]?.heading).toBe("架空の依頼")
  })

  it("ピンでない、それより前と、ほかの作業ツリーの行は出さない", () => {
    const { count } = sessionOutline({
      rows: [
        row({ sessionId: "aa00-0001", group: "earlier" }),
        row({ sessionId: "bb00-0001", inCurrentWorktree: false }),
      ],
      at: AT,
    })

    expect(count).toBe(1)
  })

  it("ピンの行を先頭の群に挿した時刻の新しい順で出し、日付の群に重ねない。今日昨日の外のピンも出し、ほかの作業ツリーのピンは出さない", () => {
    const { sections, count, detailRows } = sessionOutline({
      rows: [
        pinnedRow("aa00-0001", { heading: "架空の古いピン", pinnedAt: AT - 3 * DAY, daysLeft: 20 }),
        pinnedRow("bb00-0001", {
          heading: "架空の前のピン",
          group: "earlier",
          pinnedAt: AT - DAY,
          daysLeft: 20,
        }),
        pinnedRow("cc00-0001", {
          heading: "架空のよそのピン",
          inCurrentWorktree: false,
          pinnedAt: AT,
          daysLeft: 20,
        }),
        row({ sessionId: "dd00-0001", heading: "架空の今日の行" }),
        row({ sessionId: "ee00-0001", heading: "架空の昨日の行", group: "yesterday" }),
      ],
      currentSessionId: checkedSessionId("fa00-0001"),
      firstTurnTitle: "架空の依頼",
      at: AT,
    })

    expect(headingsBySection(sections)).toEqual([
      ["pinned", ["架空の前のピン", "架空の古いピン"]],
      ["today", ["架空の依頼", "架空の今日の行"]],
      ["yesterday", ["架空の昨日の行"]],
    ])
    expect(count).toBe(5)
    expect(detailRows.map((r) => r.heading)).toEqual([
      "架空の前のピン",
      "架空の古いピン",
      "架空の依頼",
      "架空の今日の行",
      "架空の昨日の行",
    ])
  })

  it.each([
    ["一覧の見出し", "架空の一覧の見出し", "架空の一覧の見出し"],
    ["最初のやり取りの題", undefined, "架空の依頼"],
  ] as const)(
    "いまのセッションがピンなら、ピンの群の先頭に「いま」で出し今日に重ねない（見出しは%s）",
    (_, currentHeading, expected) => {
      const { sections, count, detailRows } = sessionOutline({
        rows: [
          pinnedRow("aa00-0001", {
            current: true,
            heading: currentHeading ?? "（題なし）",
            pinnedAt: AT - 2 * DAY,
            daysLeft: 3,
          }),
          pinnedRow("bb00-0001", { heading: "架空の新しいピン", pinnedAt: AT, daysLeft: 20 }),
          row({ sessionId: "cc00-0001", heading: "架空の今日の行" }),
        ],
        currentSessionId: checkedSessionId("aa00-0001"),
        ...(currentHeading === undefined ? {} : { currentHeading }),
        firstTurnTitle: "架空の依頼",
        at: AT,
      })

      expect(headingsBySection(sections)).toEqual([
        ["pinned", [expected, "架空の新しいピン"]],
        ["today", ["架空の今日の行"]],
      ])
      expect(sections[0]?.rows[0]).toMatchObject({
        timeLabel: "いま",
        current: true,
        pin: { label: "あと 3 日" },
      })
      expect(count).toBe(3)
      expect(detailRows.map((r) => r.heading)).toEqual([
        expected,
        "架空の新しいピン",
        "架空の今日の行",
      ])
    },
  )

  it.each([
    [7, { label: "あと 7 日", title: "あと 7 日で消える（Claude Code が transcript を消す）" }],
    [6.5, { label: "あと 7 日", title: "あと 7 日で消える（Claude Code が transcript を消す）" }],
    [8, { title: "あと 8 日で消える（Claude Code が transcript を消す）" }],
    [0, { label: "まもなく消える", title: "まもなく消える（Claude Code が transcript を消す）" }],
    [-2, { label: "まもなく消える", title: "まもなく消える（Claude Code が transcript を消す）" }],
  ] as const)(
    "残り %s 日のピンの行は、7日以下のときだけ日数を出し、title にはいつも出す",
    (daysLeft, pin) => {
      const { sections } = sessionOutline({
        rows: [pinnedRow("aa00-0001", { pinnedAt: AT, daysLeft })],
        at: AT,
      })

      expect(sections[0]?.rows[0]?.pin).toStrictEqual(pin)
    },
  )
})
