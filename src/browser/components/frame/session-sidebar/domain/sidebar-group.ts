// サイドバーの行をリポジトリの群に束ねる。並びは作業ツリーの一覧（`WorktreeList`）、セッションの値は概況（`SessionOverview`）から取る。
// 行の描画・⌃⌥A・頭のボタンは、どれもこの並びを読む。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { WorktreeCreation } from "../../../../../shared/worktree/worktree-creation.ts"
import type {
  RepositoryWorktree,
  WorktreeList,
  WorktreeRepository,
} from "../../../../../shared/worktree/worktree-list.ts"
import { worktreeNameOf } from "./session-row-view.ts"

/** `elsewhere` は git の外の件の群、`none` は作業ツリーがまだ分からない件を置く末尾。 */
export type SidebarGroupHeading =
  | { readonly kind: "repository"; readonly name: string; readonly path: string }
  | { readonly kind: "elsewhere" }
  | { readonly kind: "none" }

export type SidebarGroup = {
  readonly key: string
  readonly heading: SidebarGroupHeading
  readonly sessionCount: number
  readonly rows: readonly SidebarGroupRow[]
}

/** `vacant` はセッションの無い作業ツリー、`creation` は作っている最中か作るのに失敗した作業ツリー、`lane` は tw が管理する作業ツリー。 */
export type SidebarGroupRow =
  | {
      readonly kind: "session"
      readonly key: string
      readonly overview: SessionOverview
      /** 置いた作業ツリー。git の外の件と、まだ分からない件には無い。 */
      readonly worktree?: Pick<RepositoryWorktree, "path" | "removable">
    }
  | {
      readonly kind: "vacant"
      readonly key: string
      readonly path: string
      readonly name: string
      readonly branch?: string
      readonly removable: boolean
    }
  | { readonly kind: "creation"; readonly key: string; readonly creation: WorktreeCreation }
  | {
      readonly kind: "lane"
      readonly key: string
      readonly path: string
      readonly name: string
      readonly task: string
      /** 着手の記録が無く、解放を待っているか。 */
      readonly leftover: boolean
    }

export type SidebarSessionRow = Extract<SidebarGroupRow, { readonly kind: "session" }>
export type SidebarVacantRow = Extract<SidebarGroupRow, { readonly kind: "vacant" }>

type Placed = {
  readonly overview: SessionOverview
  readonly place:
    | { readonly kind: "worktree"; readonly path: string }
    | { readonly kind: "elsewhere" }
    | { readonly kind: "unknown" }
}

/** 群の並びを決める分。 */
type SidebarWorktrees = Pick<WorktreeList, "repositories" | "placements">

const EMPTY_LIST = { repositories: [], placements: [] } satisfies SidebarWorktrees

/** `list` が届くまでは、全件を見出しの無い1つの群に概況の順で並べる。行の無い群は作らない。 */
export function sidebarGroupsOf(
  overviews: readonly SessionOverview[],
  list: SidebarWorktrees = EMPTY_LIST,
): readonly SidebarGroup[] {
  const placed = overviews.map((overview) => placedOf(overview, list))
  const nestedTasks: ReadonlySet<string> = new Set(
    overviews.flatMap(({ lanes }) => lanes.map(({ taskId }) => taskId)),
  )
  const sessionRowsAt = (kind: "elsewhere" | "unknown"): readonly SidebarGroupRow[] =>
    placed.filter(({ place }) => place.kind === kind).map(({ overview }) => sessionRowOf(overview))
  return [
    ...list.repositories.map((repository) => repositoryGroupOf(repository, placed, nestedTasks)),
    groupOf("elsewhere", { kind: "elsewhere" }, sessionRowsAt("elsewhere")),
    groupOf("none", { kind: "none" }, sessionRowsAt("unknown")),
  ].filter(({ rows }) => rows.length > 0)
}

/** 画面の並びの順の概況。 */
export function overviewsInRowOrder(groups: readonly SidebarGroup[]): readonly SessionOverview[] {
  return groups.flatMap(({ rows }) =>
    rows.flatMap((row) => (row.kind === "session" ? [row.overview] : [])),
  )
}

/** 画面の並びの順の、セッションの無い作業ツリー。 */
export function vacantRowsOf(groups: readonly SidebarGroup[]): readonly SidebarVacantRow[] {
  return groups.flatMap(({ rows }) => rows.filter((row) => row.kind === "vacant"))
}

/** 空いた番号は次の件が使い回すので、cwd がそのまま一致する作業ツリーを、一覧を読んだ時点の番号より先に見る。 */
function placedOf(overview: SessionOverview, list: SidebarWorktrees): Placed {
  const listed = list.repositories.some(({ worktrees }) =>
    worktrees.some(({ path }) => path === overview.cwd),
  )
  if (listed) {
    return { overview, place: { kind: "worktree", path: overview.cwd } }
  }
  const placement = list.placements.find(({ slot }) => slot === overview.slot)
  if (placement === undefined) {
    return { overview, place: { kind: "unknown" } }
  }
  return {
    overview,
    place:
      placement.worktree === undefined
        ? { kind: "elsewhere" }
        : { kind: "worktree", path: placement.worktree },
  }
}

/** まだ作業ツリーの並びに無い作成の行は、末尾に置く。 */
function repositoryGroupOf(
  { name, path, worktrees, creations }: WorktreeRepository,
  placed: readonly Placed[],
  nestedTasks: ReadonlySet<string>,
): SidebarGroup {
  const unlisted = creations.filter(
    ({ place }) => !worktrees.some((worktree) => worktree.path === place),
  )
  return groupOf(path, { kind: "repository", name, path }, [
    ...worktrees.flatMap((worktree) =>
      worktreeRowsOf(worktree, placed, {
        creation: creations.find(({ place }) => place === worktree.path),
        nestedTasks,
      }),
    ),
    ...unlisted.map(creationRowOf),
  ])
}

/**
 * レーンの行は、その作業ツリーのセッションの行より先に置く。作っている作業ツリーも、セッションが加わったあとはセッションの行だけにする。
 * 起点の行の下の入れ子の行に出ているレーンは、セッションの無いあいだレーンの行を出さない（同じレーンを2か所に出さない）。
 */
function worktreeRowsOf(
  { path, branch, lane, removable }: RepositoryWorktree,
  placed: readonly Placed[],
  {
    creation,
    nestedTasks,
  }: { readonly creation?: WorktreeCreation; readonly nestedTasks: ReadonlySet<string> },
): readonly SidebarGroupRow[] {
  const name = worktreeNameOf(path)
  const sessions = placed
    .filter(({ place }) => place.kind === "worktree" && place.path === path)
    .map(({ overview }) => ({ ...sessionRowOf(overview), worktree: { path, removable } }))
  if (lane !== undefined) {
    const { task, state } = lane
    return sessions.length === 0 && nestedTasks.has(task)
      ? []
      : [
          { kind: "lane", key: `lane:${path}`, path, name, task, leftover: state === "LEFTOVER" },
          ...sessions,
        ]
  }
  if (sessions.length > 0) {
    return sessions
  }
  return [
    creation === undefined
      ? { kind: "vacant", key: `vacant:${path}`, path, name, branch, removable }
      : creationRowOf(creation),
  ]
}

function creationRowOf(creation: WorktreeCreation): SidebarGroupRow {
  return { kind: "creation", key: `creation:${creation.place}`, creation }
}

function sessionRowOf(overview: SessionOverview): SidebarSessionRow {
  return { kind: "session", key: `session:${String(overview.slot)}`, overview }
}

function groupOf(
  key: string,
  heading: SidebarGroupHeading,
  rows: readonly SidebarGroupRow[],
): SidebarGroup {
  return {
    key,
    heading,
    sessionCount: rows.filter(({ kind }) => kind === "session").length,
    rows,
  }
}
