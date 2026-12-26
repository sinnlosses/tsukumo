// 新しい作業ツリーの既定の名前・置き場の親と、作る頼みを断る理由の決め方。

import { entries, groupBy, sortBy, unique } from "remeda"

import type {
  CreateWorktreeRequest,
  CreationChoice,
  WorktreeSeries,
} from "../../../shared/worktree/worktree-creation.ts"

/** 作業ツリー1つの名前と、置かれているディレクトリ。 */
export type PlacedWorktree = { readonly name: string; readonly directory: string }

/** 名前は `refs/heads/`・`refs/remotes/origin/` を外した形。 */
export type RepositoryBranches = {
  readonly local: readonly string[]
  readonly remote: readonly string[]
  readonly defaultBranch: string
}

/** リポジトリ1つの、作る既定と選択肢を決める材料。`worktrees` は `git worktree list` の順で、先頭が本体のチェックアウト。 */
export type CreationMaterial = {
  readonly repository: CreationChoice["repository"]
  readonly worktrees: readonly PlacedWorktree[]
  readonly branches: RepositoryBranches
  /** 置き場の親に既にあるものの名前。 */
  readonly takenNames: readonly string[]
  readonly hasLockfile: boolean
}

/** 頼み1つを受けるかを決める材料。`branches` はブランチを読めなければ無い。 */
export type CreationFacts = {
  readonly nameUsable: boolean
  readonly branchUsable: boolean
  readonly branches?: RepositoryBranches
  readonly worktreeNames: readonly string[]
  readonly place: string
  readonly placeExists: boolean
}

const SERIES_NAME_PATTERN = /^(.+)-([1-9][0-9]*)$/u

/** 並びが無いときの最初の番号（本体のチェックアウトを 1 と数える）。 */
const FIRST_WORKTREE_NUMBER = 2

type SeriesMember = PlacedWorktree & { readonly base: string; readonly number: number }

/**
 * 既定の名前は並びの次の番号（並びが無ければ `<リポジトリ名>-2`）で、作業ツリーの名前・手元のブランチ・置き場に既にあるものと重なれば番号を進める。
 * 元にできるブランチが無いか、本体のチェックアウトが分からなければ undefined。
 */
export function creationChoiceOf(material: CreationMaterial): CreationChoice | undefined {
  const { repository, worktrees, branches, takenNames, hasLockfile } = material
  const parent = worktreeParentOf(repository.name, worktrees)
  const available = unique([...branches.remote, ...branches.local])
  const defaultBranch = available.includes(branches.defaultBranch)
    ? branches.defaultBranch
    : available[0]
  if (parent === undefined || defaultBranch === undefined) {
    return undefined
  }
  const taken = new Set([...worktrees.map(({ name }) => name), ...branches.local, ...takenNames])
  const series = seriesOf(seriesMembersOf(repository.name, worktrees))
  return {
    repository,
    name: freeNameOf(series?.base ?? repository.name, taken, nextNumberOf(series)),
    series,
    parent,
    branches: unique([defaultBranch, ...available]),
    hasLockfile,
  }
}

/**
 * 並びの作業ツリーの親のうち最も多いもの（同数なら番号の最も大きい作業ツリーの親）、並びが無ければ本体の親。
 * 本体のチェックアウトが分からなければ undefined。
 */
export function worktreeParentOf(
  repositoryName: string,
  worktrees: readonly PlacedWorktree[],
): string | undefined {
  const members = seriesMembersOf(repositoryName, worktrees)
  const [chosen] = sortBy(
    entries(groupBy(members, ({ directory }) => directory)),
    [([, group]) => group.length, "desc"],
    [([, group]) => Math.max(...group.map(({ number }) => number)), "desc"],
  )
  return chosen?.[0] ?? worktrees[0]?.directory
}

/** 名前・ブランチ名・元のブランチを断る理由。受けるなら undefined。置き場が空いているかは見ない。 */
export function creationRefusalOf(
  request: CreateWorktreeRequest,
  facts: CreationFacts,
): string | undefined {
  const { branches } = facts
  if (request.name.includes("/") || !facts.nameUsable) {
    return `名前に使えない字がある: ${request.name}`
  }
  if (!facts.branchUsable) {
    return `ブランチ名に使えない字がある: ${request.branch}`
  }
  if (branches === undefined) {
    return "リポジトリのブランチを読めなかった"
  }
  if (![...branches.local, ...branches.remote].includes(request.base)) {
    return `元にするブランチが無い: ${request.base}`
  }
  if (branches.local.includes(request.branch)) {
    return `ブランチが既にある: ${request.branch}`
  }
  return facts.worktreeNames.includes(request.name)
    ? `同じ名前の作業ツリーがある: ${request.name}`
    : undefined
}

/**
 * 本体のチェックアウトを除いた作業ツリーの名前を `<基>-<番号>` に割り、基ごとに束ねた並びの1つ。
 * リポジトリ名と同じ基があればそれ、無ければ数の最も多い基（同数なら辞書順で先）。
 */
function seriesMembersOf(
  repositoryName: string,
  worktrees: readonly PlacedWorktree[],
): readonly SeriesMember[] {
  const members = worktrees.slice(1).flatMap((worktree): readonly SeriesMember[] => {
    const [, base, number] = SERIES_NAME_PATTERN.exec(worktree.name) ?? []
    return base === undefined || number === undefined
      ? []
      : [{ ...worktree, base, number: Number(number) }]
  })
  const byBase = groupBy(members, ({ base }) => base)
  const [largest] = sortBy(entries(byBase), [([, group]) => group.length, "desc"], ([base]) => base)
  return byBase[repositoryName] ?? largest?.[1] ?? []
}

function seriesOf(members: readonly SeriesMember[]): WorktreeSeries | undefined {
  const [first] = members
  const numbers = members.map(({ number }) => number)
  return first === undefined
    ? undefined
    : { base: first.base, min: Math.min(...numbers), max: Math.max(...numbers) }
}

function nextNumberOf(series?: WorktreeSeries): number {
  return series === undefined ? FIRST_WORKTREE_NUMBER : series.max + 1
}

function freeNameOf(base: string, taken: ReadonlySet<string>, number: number): string {
  const name = `${base}-${String(number)}`
  return taken.has(name) ? freeNameOf(base, taken, number + 1) : name
}
