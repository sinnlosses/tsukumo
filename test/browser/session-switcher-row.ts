// テストが使う、架空のセッションの一覧の行。

import type { SessionSwitcherRow } from "../../src/browser/features/session-switcher/session-switcher-row.ts"
import { checkedSessionId } from "../fixture/session-id.ts"

export function sessionSwitcherRow(
  sessionId: string,
  over: Partial<Omit<SessionSwitcherRow, "sessionId">> = {},
): SessionSwitcherRow {
  return {
    kind: "session",
    sessionId: checkedSessionId(sessionId),
    shortId: sessionId.slice(0, 2).toUpperCase(),
    heading: "架空の作業",
    ownHeading: "架空の作業",
    updatedAt: 0,
    group: "today",
    dayLabel: "今日",
    timeLabel: "10:00",
    clockLabel: "10:00",
    rangeLabel: "9/26 09:00 – 10:00",
    taskIds: [],
    current: false,
    worktree: "fictional-tree",
    inCurrentWorktree: true,
    occupiedElsewhere: false,
    ...over,
  }
}
