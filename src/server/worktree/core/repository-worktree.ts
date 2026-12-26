// `git worktree list` の出力を作業ツリーの並びにし、cwd を作業ツリーに当てる。

import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { WorktreeList, WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"

/** `git worktree list` の作業ツリー1つ。 */
export type ListedWorktree = { readonly path: string; readonly branch?: string }

const BRANCH_REF_PREFIX = "refs/heads/"

/**
 * `git worktree list --porcelain -z` の出力を読む。欄は NUL で終わり、作業ツリーの区切りは空の欄。
 * bare と prunable（ディレクトリが消えた）はセッションを始められないので落とす。
 */
export function parseWorktreeList(output: string): readonly ListedWorktree[] {
  return output.split("\0\0").flatMap((record) => {
    const fields = record.split("\0")
    const path = fieldValue(fields, "worktree")
    if (path === undefined || hasField(fields, "bare") || hasField(fields, "prunable")) {
      return []
    }
    const ref = fieldValue(fields, "branch")
    return [
      ref?.startsWith(BRANCH_REF_PREFIX) === true
        ? { path, branch: ref.slice(BRANCH_REF_PREFIX.length) }
        : { path },
    ]
  })
}

/** 番号ごとに、cwd を含む作業ツリーのうち最も長いパスのものを当てる。作業ツリーと cwd のパスは realpath にそろえてから渡す。 */
export function worktreeListOf(
  repositories: readonly WorktreeRepository[],
  sessions: readonly { readonly slot: SessionSlot; readonly cwd: string }[],
): Omit<WorktreeList, "home"> {
  const worktrees = repositories.flatMap((repository) => repository.worktrees)
  return {
    repositories,
    placements: sessions.map(({ slot, cwd }) => {
      const owner = owningWorktree(worktrees, cwd)
      return owner === undefined ? { slot } : { slot, worktree: owner.path }
    }),
  }
}

export function isInsideWorktree(worktreePath: string, cwd: string): boolean {
  return cwd === worktreePath || cwd.startsWith(`${worktreePath}/`)
}

/** `cwd` を含む作業ツリーのうち、最も長いパスのもの。 */
export function owningWorktree<Worktree extends { readonly path: string }>(
  worktrees: readonly Worktree[],
  cwd: string,
): Worktree | undefined {
  const [owner] = worktrees
    .filter(({ path }) => isInsideWorktree(path, cwd))
    .toSorted((a, b) => b.path.length - a.path.length)
  return owner
}

function fieldValue(fields: readonly string[], name: string): string | undefined {
  return fields.find((field) => field.startsWith(`${name} `))?.slice(name.length + 1)
}

/** 値の無い欄と、理由つきの欄（`prunable <理由>`）の両方に当たる。 */
function hasField(fields: readonly string[], name: string): boolean {
  return fields.some((field) => field === name || field.startsWith(`${name} `))
}
