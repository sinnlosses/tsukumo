// サイドバーの行をリポジトリの群に束ねる。並びは作業ツリーの一覧（`WorktreeList`）、セッションの値は概況（`SessionOverview`）から取る。
// 行の描画・⌃⌥A・頭のボタンは、どれもこの並びを読む。

import { partition } from "remeda"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionRestoration } from "../../../../../shared/session/session-restoration.ts"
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
  /** 「空き n」に畳む、本体を除くセッションの無い作業ツリー。`rows` には含めない。 */
  readonly vacants: readonly SidebarVacantRow[]
  /** セッションを始められる場所。リポジトリの群だけが持つ。 */
  readonly places: readonly SidebarPlace[]
}

/** 本体か作業ツリー1つ。レーンと、作っている最中の作業ツリーは含まない。並びは `git worktree list` の順。 */
export type SidebarPlace = {
  readonly path: string
  readonly name: string
  readonly branch?: string
  /** 戻す途中のものを含むセッションの数。 */
  readonly sessionCount: number
}

/** `restoration` は保存から戻す途中か戻せなかったセッション、`vacant` はセッションの無い作業ツリー、`creation` は作っている最中か作るのに失敗した作業ツリー、`lane` は tw が管理する作業ツリー。 */
export type SidebarGroupRow =
  | {
      readonly kind: "session"
      readonly key: string
      readonly overview: SessionOverview
      /** 置いた作業ツリー。git の外の件と、まだ分からない件には無い。 */
      readonly worktree?: Pick<RepositoryWorktree, "path" | "removable">
    }
  | {
      readonly kind: "restoration"
      readonly key: string
      readonly restoration: SessionRestoration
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

/**
 * `list` が届くまでは、全件を見出しの無い1つの群に概況の順で並べる。行の無い群は作らない。
 * `list` は戻す件の置き場を持たないので、cwd が作業ツリーのパスと一致しない戻す件は末尾の群に置く。
 */
export function sidebarGroupsOf(
  {
    overviews,
    restorations,
  }: {
    readonly overviews: readonly SessionOverview[]
    readonly restorations: readonly SessionRestoration[]
  },
  list: SidebarWorktrees = EMPTY_LIST,
): readonly SidebarGroup[] {
  const placed = overviews.map((overview) => placedOf(overview, list))
  const nestedTasks: ReadonlySet<string> = new Set(
    overviews.flatMap(({ lanes }) => lanes.map(({ taskId }) => taskId)),
  )
  const sessionRowsAt = (kind: "elsewhere" | "unknown"): readonly SidebarGroupRow[] =>
    placed.filter(({ place }) => place.kind === kind).map(({ overview }) => sessionRowOf(overview))
  const [listed, unlisted] = partition(restorations, ({ cwd }) => isWorktreeListed(list, cwd))
  return [
    ...list.repositories.map((repository) =>
      repositoryGroupOf(repository, { placed, restorations: listed, nestedTasks }),
    ),
    groupOf("elsewhere", { kind: "elsewhere" }, sessionRowsAt("elsewhere")),
    groupOf("none", { kind: "none" }, [
      ...sessionRowsAt("unknown"),
      ...unlisted.map(restorationRowOf),
    ]),
  ].filter(({ rows, vacants }) => rows.length > 0 || vacants.length > 0)
}

/** 画面の並びの順の概況。 */
export function overviewsInRowOrder(groups: readonly SidebarGroup[]): readonly SessionOverview[] {
  return groups.flatMap(({ rows }) =>
    rows.flatMap((row) => (row.kind === "session" ? [row.overview] : [])),
  )
}

/** 群の名前。作業ツリーがまだ分からない件の群には無い。 */
export function headingLabelOf(heading: SidebarGroupHeading): string | undefined {
  switch (heading.kind) {
    case "repository":
      return heading.name
    case "elsewhere":
      return "ほかのディレクトリ"
    case "none":
      return undefined
  }
}

/** 空いた番号は次の件が使い回すので、cwd がそのまま一致する作業ツリーを、一覧を読んだ時点の番号より先に見る。 */
function placedOf(overview: SessionOverview, list: SidebarWorktrees): Placed {
  if (isWorktreeListed(list, overview.cwd)) {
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

function isWorktreeListed({ repositories }: SidebarWorktrees, cwd: string): boolean {
  return repositories.some(({ worktrees }) => worktrees.some(({ path }) => path === cwd))
}

/** 作業ツリーの行を決めるのに読む、全群ぶんの値。 */
type RowSource = {
  readonly placed: readonly Placed[]
  readonly restorations: readonly SessionRestoration[]
  readonly nestedTasks: ReadonlySet<string>
}

/** 本体の作業ツリー（パスがリポジトリのパスと同じ）の空き行の名前。 */
const MAIN_WORKTREE_NAME = "本体"

/**
 * まだ作業ツリーの並びに無い作成の行は、末尾に置く。
 * 本体の空き行は、群にセッション（戻す途中のものを含む）が1つも無いときだけ残す。
 */
function repositoryGroupOf(
  { name, path, worktrees, creations }: WorktreeRepository,
  source: RowSource,
): SidebarGroup {
  const unlisted = creations.filter(
    ({ place }) => !worktrees.some((worktree) => worktree.path === place),
  )
  const rows = [
    ...worktrees.flatMap((worktree) =>
      worktreeRowsOf(
        worktree,
        source,
        creations.find(({ place }) => place === worktree.path),
      ),
    ),
    ...unlisted.map(creationRowOf),
  ]
  const occupied = rows.some(({ kind }) => kind === "session" || kind === "restoration")
  const [vacants, shown] = partition(
    rows,
    (row): row is SidebarVacantRow => row.kind === "vacant" && row.path !== path,
  )
  return groupOf(path, { kind: "repository", name, path }, shown.flatMap(mainRowsOf), {
    vacants,
    places: placesOf({ path, worktrees, creations }, source),
  })

  function mainRowsOf(row: SidebarGroupRow): readonly SidebarGroupRow[] {
    if (row.kind !== "vacant") {
      return [row]
    }
    return occupied ? [] : [{ ...row, name: MAIN_WORKTREE_NAME }]
  }
}

function placesOf(
  {
    path: repositoryPath,
    worktrees,
    creations,
  }: Pick<WorktreeRepository, "path" | "worktrees" | "creations">,
  { placed, restorations }: RowSource,
): readonly SidebarPlace[] {
  return worktrees
    .filter(
      ({ path, lane }) =>
        lane === undefined &&
        !creations.some(({ place, state }) => place === path && state.kind === "creating"),
    )
    .map(({ path, branch }) => ({
      path,
      name: path === repositoryPath ? MAIN_WORKTREE_NAME : worktreeNameOf(path),
      ...(branch !== undefined && { branch }),
      sessionCount:
        placed.filter(({ place }) => place.kind === "worktree" && place.path === path).length +
        restorations.filter(({ cwd }) => cwd === path).length,
    }))
}

/**
 * 戻す途中か戻せなかった件の行は、同じ作業ツリーのセッションの行のあとに続け、セッションの行と同じ扱いにする。
 * レーンの行は、その作業ツリーのセッションの行より先に置く。作っている作業ツリーも、セッションが加わったあとはセッションの行だけにする。
 * 起点の行の下の入れ子の行に出ているレーンは、セッションの無いあいだレーンの行を出さない（同じレーンを2か所に出さない）。
 */
function worktreeRowsOf(
  { path, branch, lane, removable }: RepositoryWorktree,
  { placed, restorations, nestedTasks }: RowSource,
  creation?: WorktreeCreation,
): readonly SidebarGroupRow[] {
  const name = worktreeNameOf(path)
  const sessions: readonly SidebarGroupRow[] = [
    ...placed
      .filter(({ place }) => place.kind === "worktree" && place.path === path)
      .map(({ overview }) => ({ ...sessionRowOf(overview), worktree: { path, removable } })),
    ...restorations.filter(({ cwd }) => cwd === path).map(restorationRowOf),
  ]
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

function restorationRowOf(restoration: SessionRestoration): SidebarGroupRow {
  return { kind: "restoration", key: `restoration:${String(restoration.slot)}`, restoration }
}

function sessionRowOf(overview: SessionOverview): SidebarSessionRow {
  return { kind: "session", key: `session:${String(overview.slot)}`, overview }
}

function groupOf(
  key: string,
  heading: SidebarGroupHeading,
  rows: readonly SidebarGroupRow[],
  { vacants = [], places = [] }: Partial<Pick<SidebarGroup, "vacants" | "places">> = {},
): SidebarGroup {
  return {
    key,
    heading,
    sessionCount: rows.filter(({ kind }) => kind === "session").length,
    rows,
    vacants,
    places,
  }
}
