// セッションの一覧の行を、範囲と探す語で絞り、軸ごとの群に分ける。

import { countBy } from "remeda"

import { foldForSearch } from "../../utils/search-fold.ts"
import type { SessionListRow } from "./session-switcher-row.ts"

/** 探す欄の案内の字。並べる語は、語を当てる値（`matches`）と同じ。 */
export const SESSION_SEARCH_PLACEHOLDER = "ID・題・タスク番号・作業ツリー名で探す"

export type SessionBrowserAxis = "day" | "worktree" | "task"

export type SessionBrowserScope = "all" | "here"

export type SessionBrowserFilter = {
  readonly axis: SessionBrowserAxis
  readonly scope: SessionBrowserScope
  readonly query: string
}

/** `headingShared` は、同じ題の行がほかにも描かれているか。 */
export type SessionBrowserRow = SessionListRow & { readonly headingShared: boolean }

type SessionBrowserGroup = {
  readonly key: string
  readonly label: string
  /** 描く件数の上限で切る前の数。 */
  readonly count: number
  readonly rows: readonly SessionBrowserRow[]
}

export type SessionBrowserView = {
  readonly groups: readonly SessionBrowserGroup[]
  /** 描く順に並べた、描く行の全部。 */
  readonly rows: readonly SessionBrowserRow[]
  readonly matchCount: number
  /** 当たったのに、上限を超えて描いていない数。 */
  readonly remainingCount: number
}

/** どの群にも属さない行の鍵。この群は末尾に置く。 */
const REST_KEY = ""

type GroupName = { readonly key: string; readonly label: string }

const GROUP_NAME_OF = {
  day: (row) => ({ key: row.dayLabel, label: row.dayLabel }),
  worktree: (row) =>
    row.kind === "session"
      ? { key: row.worktree, label: row.worktree }
      : { key: REST_KEY, label: "作業ツリーの記録なし" },
  task: (row) => {
    const [taskId] = row.taskIds
    return taskId === undefined
      ? { key: REST_KEY, label: "タスクなし" }
      : { key: taskId, label: `${taskId} ${row.leadTaskName ?? ""}` }
  },
} as const satisfies Record<SessionBrowserAxis, (row: SessionListRow) => GroupName>

export function browserGroups(
  rows: readonly SessionListRow[],
  filter: SessionBrowserFilter,
  limit: number,
): SessionBrowserView {
  const nameOf = GROUP_NAME_OF[filter.axis]
  const matched = rows
    .filter((row) => inScope(row, filter.scope) && matches(row, filter.query))
    .toSorted((left, right) => right.updatedAt - left.updatedAt)
  const byKey = [...Map.groupBy(matched, (row) => nameOf(row).key)]
  const ordered = [
    ...byKey.filter(([key]) => key !== REST_KEY),
    ...byKey.filter(([key]) => key === REST_KEY),
  ]
  const drawn = withSharedHeadings(ordered.flatMap(([, members]) => members).slice(0, limit))
  const drawnByKey = Map.groupBy(drawn, (row) => nameOf(row).key)

  return {
    groups: ordered.flatMap(([key, [newest, ...older]]) => {
      const members = drawnByKey.get(key)
      return newest === undefined || members === undefined
        ? []
        : [{ key, label: nameOf(newest).label, count: older.length + 1, rows: members }]
    }),
    rows: drawn,
    matchCount: matched.length,
    remainingCount: matched.length - drawn.length,
  }
}

/** 描く行の全部を渡す。 */
export function withSharedHeadings(rows: readonly SessionListRow[]): readonly SessionBrowserRow[] {
  const counts = countBy(rows, (row) => row.heading)
  return rows.map((row) => ({ ...row, headingShared: (counts[row.heading] ?? 0) > 1 }))
}

function inScope(row: SessionListRow, scope: SessionBrowserScope): boolean {
  return scope === "all" || (row.kind === "session" && row.inCurrentWorktree)
}

function matches(row: SessionListRow, query: string): boolean {
  const needle = foldForSearch(query.trim())
  return (
    needle === "" ||
    [
      row.shortId,
      row.heading,
      ...row.taskIds,
      ...(row.kind === "session" ? [row.worktree] : []),
    ].some((field) => foldForSearch(field).includes(needle))
  )
}
