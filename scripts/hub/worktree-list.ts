// `git worktree list` の出力を作業ツリーの並びにし、行の cwd を当てる。外の世界に触らない。

import { parseWorktreePorcelain } from "../shared/worktree-porcelain.ts"

/** tw が管理するレーンの作業ツリーの印。`LEFTOVER` は着手の記録が無く解放待ち。 */
export type WorktreeLane = {
  readonly task: string
  readonly state: "ACTIVE" | "LEFTOVER"
}

/**
 * `git worktree list` の作業ツリー1つ。`branch` は `refs/heads/` を外した名前で、detached HEAD では無い。
 * `lane` は起点の作業ツリーの下に入れ子で出すレーンのときだけある。
 */
export type RepositoryWorktree = {
  readonly path: string
  readonly branch?: string
  readonly lane?: WorktreeLane
}

/**
 * `git worktree list --porcelain -z` の出力を作業ツリーの並びにする。
 * bare と prunable（ディレクトリが消えた）は部屋を起こせないので落とす。
 */
export function parseWorktreeList(output: string): readonly RepositoryWorktree[] {
  return parseWorktreePorcelain(output).flatMap(({ path, branch, bare, prunable }) => {
    if (bare || prunable) return []
    return [{ path, ...(branch === undefined ? {} : { branch }) }]
  })
}

/**
 * `cwd` を含む作業ツリーのうち最も長いパスのもの（入れ子の作業ツリー）。当たる作業ツリーが無ければ undefined。
 * `cwd` と作業ツリーのパスは同じ形（realpath）にそろえてから渡す。
 */
export function owningWorktree(
  worktrees: readonly RepositoryWorktree[],
  cwd: string,
): RepositoryWorktree | undefined {
  const [owner] = worktrees
    .filter((worktree) => cwd === worktree.path || cwd.startsWith(`${worktree.path}/`))
    .toSorted((a, b) => b.path.length - a.path.length)
  return owner
}
