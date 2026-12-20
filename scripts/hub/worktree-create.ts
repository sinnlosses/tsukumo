// 作業ツリーの口の型（作る・検査する・消す）と、作る中身・置き場の決め方。外の世界に触らない。

import { basename, dirname, join } from "node:path"

import { entries, groupBy, sortBy, unique } from "remeda"

import type { RoomRepository } from "./room-grid.ts"
import type { RepositoryWorktrees } from "./room-group.ts"
import type { PreparationOutcome, PreparationReport } from "./room-slot.ts"
import type { WorktreeGitInspection, WorktreeTarget } from "./worktree-inspect.ts"
import type { RepositoryWorktree } from "./worktree-list.ts"
import type { WorktreeRemoval, WorktreeRemovalOutcome } from "./worktree-remove.ts"

/** 作業ツリーの操作の口。サーバは実装を知らずにこの型だけを受ける。 */
export type HubWorktrees = {
  /** 作業ツリーを作り、依存を入れる。失敗しても作りかけの作業ツリーは消さない。 */
  readonly create: (
    creation: WorktreeCreation,
    report: PreparationReport,
  ) => Promise<PreparationOutcome>
  /** 消す前の git の検査。読めなかった検査は `unreadable` にして、失敗で投げない。 */
  readonly inspect: (target: WorktreeTarget) => Promise<WorktreeGitInspection>
  /** 作業ツリーを消し、`branch` があれば `git branch -d` で枝を消す。 */
  readonly remove: (removal: WorktreeRemoval) => Promise<WorktreeRemovalOutcome>
}

/**
 * 境界で確かめた作る中身。`repositoryCwd` は本体のチェックアウト、`place` は作る作業ツリーの絶対パス、
 * `base` は元にするブランチの名前（`origin/` を外した形）、`install` は依存を入れる印。
 */
export type WorktreeCreation = {
  readonly repositoryCwd: string
  readonly name: string
  readonly branch: string
  readonly base: string
  readonly place: string
  readonly install: boolean
}

/** リポジトリ1つの、作るときに選べるもの。ブランチの名前は `refs/heads/`・`refs/remotes/origin/` を外した形。 */
export type CreationChoices = {
  readonly localBranches: readonly string[]
  readonly remoteBranches: readonly string[]
  readonly hasOrigin: boolean
  readonly defaultBranch: string
  readonly hasLockfile: boolean
}

/** 作業ツリーの名前の並びの基と番号の範囲。 */
export type WorktreeSeries = {
  readonly base: string
  readonly min: number
  readonly max: number
}

/**
 * 追加のダイアログの「新しい作業ツリー」の、リポジトリ1つぶんの既定と選択肢。
 * `parent` は置き場の親、`branches` は元にできるブランチ（既定が先頭）、`series` は既定の名前を決めた並び。
 */
export type WorktreeCreationChoice = {
  readonly repository: RoomRepository
  readonly name: string
  readonly series?: WorktreeSeries
  readonly parent: string
  readonly branches: readonly string[]
  readonly defaultBranch: string
  readonly hasLockfile: boolean
}

/** 作業ツリーの名前の並びの1つ（`<基>-<番号>`）。番号は先頭が 0 でない正の整数。 */
const SERIES_NAME_PATTERN = /^(.+)-([1-9][0-9]*)$/u

/** 並びが無いときの、`<リポジトリ名>-<番号>` の最初の番号（本体のチェックアウトを 1 と数える）。 */
const FIRST_WORKTREE_NUMBER = 2

type SeriesWorktree = {
  readonly path: string
  readonly base: string
  readonly number: number
}

/**
 * リポジトリ1つの「新しい作業ツリー」の既定。名前は並びの次の番号（並びが無ければ `<リポジトリ名>-2`）で、
 * そのリポジトリの作業ツリーの名前・手元のブランチ・置き場に既にあるもの（`exists`）と重なれば番号を進める。
 * 元にできるブランチが無い・本体のチェックアウトが分からないリポジトリは undefined。
 */
export function creationChoiceOf(
  entry: RepositoryWorktrees,
  choices: CreationChoices,
  exists: (path: string) => boolean,
): WorktreeCreationChoice | undefined {
  const parent = worktreeParent(entry.repository.name, entry.worktrees)
  const available = unique([...choices.remoteBranches, ...choices.localBranches])
  const defaultBranch = available.includes(choices.defaultBranch)
    ? choices.defaultBranch
    : available[0]
  if (parent === undefined || defaultBranch === undefined) {
    return undefined
  }
  const names = new Set(entry.worktrees.map(({ path }) => basename(path)))
  const { name, series } = defaultWorktreeName(
    entry.repository.name,
    entry.worktrees,
    (candidate) =>
      names.has(candidate) ||
      choices.localBranches.includes(candidate) ||
      exists(join(parent, candidate)),
  )
  return {
    repository: entry.repository,
    name,
    ...(series === undefined ? {} : { series }),
    parent,
    branches: [defaultBranch, ...available.filter((branch) => branch !== defaultBranch)],
    defaultBranch,
    hasLockfile: choices.hasLockfile,
  }
}

/**
 * 新しい作業ツリーを置く親ディレクトリ。`worktrees` は `git worktree list` の順で、先頭が本体のチェックアウト。
 * 並びの作業ツリーの親のうち最も多いもの（同数なら番号の最も大きい作業ツリーの親）、並びが無ければ本体の親。
 * 本体のチェックアウトが分からなければ undefined。
 */
export function worktreeParent(
  repositoryName: string,
  worktrees: readonly RepositoryWorktree[],
): string | undefined {
  const [main] = worktrees
  if (main === undefined) {
    return undefined
  }
  const series = worktreeSeries(repositoryName, worktrees)
  const [chosen] = sortBy(
    entries(groupBy(series, ({ path }) => dirname(path))),
    [([, members]) => members.length, "desc"],
    [([, members]) => Math.max(...members.map(({ number }) => number)), "desc"],
  )
  return chosen === undefined ? dirname(main.path) : chosen[0]
}

/**
 * 本体のチェックアウトを除いた作業ツリーの名前を `<基>-<番号>` に割り、基ごとに束ねた並びの1つ。
 * リポジトリ名と同じ基があればそれ、無ければ数の最も多い基（同数なら辞書順で先）。並びが無ければ空。
 */
function worktreeSeries(
  repositoryName: string,
  worktrees: readonly RepositoryWorktree[],
): readonly SeriesWorktree[] {
  const numbered = worktrees.slice(1).flatMap(({ path }): readonly SeriesWorktree[] => {
    const match = SERIES_NAME_PATTERN.exec(basename(path))
    return match?.[1] === undefined || match[2] === undefined
      ? []
      : [{ path, base: match[1], number: Number(match[2]) }]
  })
  const bases = groupBy(numbered, ({ base }) => base)
  const own = bases[repositoryName]
  if (own !== undefined) {
    return own
  }
  const [chosen] = sortBy(
    entries(bases),
    [([, members]) => members.length, "desc"],
    ([base]) => base,
  )
  return chosen?.[1] ?? []
}

/** 並びの次の番号の名前と、その並び。`isTaken` の名前は番号を1つずつ進めて避ける。 */
function defaultWorktreeName(
  repositoryName: string,
  worktrees: readonly RepositoryWorktree[],
  isTaken: (name: string) => boolean,
): { readonly name: string; readonly series?: WorktreeSeries } {
  const members = worktreeSeries(repositoryName, worktrees)
  const numbers = members.map(({ number }) => number)
  const [first] = members
  const series =
    first === undefined
      ? undefined
      : { base: first.base, min: Math.min(...numbers), max: Math.max(...numbers) }
  const base = series?.base ?? repositoryName
  const number = freeNumber(
    (candidate) => isTaken(`${base}-${String(candidate)}`),
    series === undefined ? FIRST_WORKTREE_NUMBER : series.max + 1,
  )
  return { name: `${base}-${String(number)}`, ...(series === undefined ? {} : { series }) }
}

function freeNumber(isTaken: (candidate: number) => boolean, candidate: number): number {
  return isTaken(candidate) ? freeNumber(isTaken, candidate + 1) : candidate
}
