// 左の列のカードの題を押した一覧の、行の並びと群。

import type { SessionId } from "../../../shared/session/session-id.ts"
import {
  browserGroups,
  withSharedHeadings,
  type SessionBrowserRow,
} from "./session-browser-group.ts"
import {
  SESSION_SWITCHER_GROUP_LABELS,
  type SessionListRow,
  type SessionSwitcherRow,
} from "./session-switcher-row.ts"

/** 上から並べる順。 */
const MENU_SECTIONS = [
  { key: "current", label: "いま" },
  { key: "pinned", label: "ピン留め" },
  { key: "today", label: SESSION_SWITCHER_GROUP_LABELS.today },
  { key: "yesterday", label: SESSION_SWITCHER_GROUP_LABELS.yesterday },
  { key: "elsewhere", label: "ほかの作業ツリーの今日" },
] as const

type MenuSectionKey = (typeof MENU_SECTIONS)[number]["key"]

const MATCH_LIMIT = 100

type SessionMenuGroup = {
  readonly key: string
  readonly label: string
  readonly rows: readonly SessionBrowserRow[]
}

export type SessionMenuView = {
  readonly groups: readonly SessionMenuGroup[]
  /** 描く順に並べた、描く行の全部。 */
  readonly rows: readonly SessionBrowserRow[]
  /** 描いていない行の数。探す語があるときは、当たったのに描いていない数。 */
  readonly restCount: number
}

type CurrentSession = {
  readonly sessionId: SessionId
  readonly shortId: string
  readonly title: string
  readonly openedAt: number
}

/** いまのセッションの見出しを `title` にそろえる。始めたばかりで一覧に載っていなければ、行を先頭に補う。 */
export function withCurrentSession(
  rows: readonly SessionListRow[],
  current: CurrentSession,
): readonly SessionListRow[] {
  return rows.some(isCurrent)
    ? rows.map((row) => (isCurrent(row) ? { ...row, heading: current.title } : row))
    : [startedNowRow(current), ...rows]
}

export function sessionMenuView(rows: readonly SessionListRow[], query: string): SessionMenuView {
  return query.trim() === "" ? menuSections(rows) : menuMatches(rows, query)
}

function isCurrent(row: SessionListRow): boolean {
  return row.kind === "session" && row.current
}

/** 語に当たる行を、並べていない行も含めた全部から探す。 */
function menuMatches(rows: readonly SessionListRow[], query: string): SessionMenuView {
  const found = browserGroups(rows, { axis: "day", scope: "all", query }, MATCH_LIMIT)
  return { groups: found.groups, rows: found.rows, restCount: found.remainingCount }
}

function menuSections(rows: readonly SessionListRow[]): SessionMenuView {
  const placed = rows.flatMap((row) => {
    const place = placeOf(row)
    return place === undefined ? [] : [{ row, ...place }]
  })
  const drawn = withSharedHeadings(
    MENU_SECTIONS.flatMap(({ key }) =>
      placed
        .filter(({ section }) => section === key)
        .toSorted((left, right) => right.orderedAt - left.orderedAt)
        .map(({ row }) => row),
    ),
  )
  return {
    groups: MENU_SECTIONS.map(({ key, label }) => ({
      key,
      label,
      rows: drawn.filter((row) => placeOf(row)?.section === key),
    })).filter((group) => group.rows.length > 0),
    rows: drawn,
    restCount: rows.length - drawn.length,
  }
}

type MenuPlace = {
  readonly section: MenuSectionKey
  /** 群の中で新しい順に並べる時刻（エポックミリ秒）。 */
  readonly orderedAt: number
}

/** 行を置く群。並べない行は無い。 */
function placeOf(row: SessionListRow): MenuPlace | undefined {
  if (row.kind === "report-only") {
    return undefined
  }
  if (row.current) {
    return { section: "current", orderedAt: row.updatedAt }
  }
  if (!row.inCurrentWorktree) {
    return row.group === "today" ? { section: "elsewhere", orderedAt: row.updatedAt } : undefined
  }
  if (row.pin !== undefined) {
    return { section: "pinned", orderedAt: row.pin.pinnedAt }
  }
  return row.group === "earlier" ? undefined : { section: row.group, orderedAt: row.updatedAt }
}

function startedNowRow({
  sessionId,
  shortId,
  title,
  openedAt,
}: CurrentSession): SessionSwitcherRow {
  return {
    kind: "session",
    sessionId,
    shortId,
    heading: title,
    ownHeading: "",
    updatedAt: openedAt,
    group: "today",
    dayLabel: SESSION_SWITCHER_GROUP_LABELS.today,
    timeLabel: "",
    clockLabel: "",
    rangeLabel: "いま",
    taskIds: [],
    current: true,
    worktree: "",
    inCurrentWorktree: true,
    occupiedElsewhere: false,
  }
}
