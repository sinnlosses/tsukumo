// `git worktree list` の出力を作業ツリーの並びにし、部屋の無い作業ツリーを選ぶ。外の世界に触らない。

/** `git worktree list` の作業ツリー1つ。`branch` は `refs/heads/` を外した名前で、detached HEAD では無い。 */
export type RepositoryWorktree = {
  readonly path: string
  readonly branch?: string
}

const BRANCH_REF_PREFIX = "refs/heads/"

/**
 * `git worktree list --porcelain -z` の出力を作業ツリーの並びにする。欄は NUL で終わり、作業ツリーの区切りは空の欄。
 * bare と prunable（ディレクトリが消えた）は部屋を起こせないので落とす。
 */
export function parseWorktreeList(output: string): readonly RepositoryWorktree[] {
  return output.split("\0\0").flatMap((record) => {
    const fields = record.split("\0")
    const path = fieldValue(fields, "worktree")
    if (
      path === undefined ||
      fields.some((field) => field === "bare" || isField(field, "prunable"))
    ) {
      return []
    }
    const ref = fieldValue(fields, "branch")
    return [
      {
        path,
        ...(ref?.startsWith(BRANCH_REF_PREFIX) === true
          ? { branch: ref.slice(BRANCH_REF_PREFIX.length) }
          : {}),
      },
    ]
  })
}

/**
 * 行の cwd を、それを含む作業ツリーのうち最も長いパスのもの（入れ子の作業ツリー）に当て、行の当たらない作業ツリーを返す。
 * `cwds` と作業ツリーのパスは同じ形（realpath）にそろえてから渡す。
 */
export function roomlessWorktrees(
  worktrees: readonly RepositoryWorktree[],
  cwds: readonly string[],
): readonly RepositoryWorktree[] {
  const occupied = cwds.flatMap((cwd) => {
    const [owner] = worktrees
      .filter((worktree) => cwd === worktree.path || cwd.startsWith(`${worktree.path}/`))
      .toSorted((a, b) => b.path.length - a.path.length)
    return owner === undefined ? [] : [owner.path]
  })
  return worktrees.filter((worktree) => !occupied.includes(worktree.path))
}

function fieldValue(fields: readonly string[], name: string): string | undefined {
  return fields.find((field) => field.startsWith(`${name} `))?.slice(name.length + 1)
}

function isField(field: string, name: string): boolean {
  return field === name || field.startsWith(`${name} `)
}
