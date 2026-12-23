// `git worktree list --porcelain -z` の出力を作業ツリーの並びに読む。外の世界に触らない。

/** `branch` は `refs/heads/` を外した名前で、detached HEAD と bare では無い。 */
export type PorcelainWorktree = {
  readonly path: string
  readonly branch?: string
  readonly detached: boolean
  readonly locked: boolean
  readonly bare: boolean
  readonly prunable: boolean
}

const BRANCH_REF_PREFIX = "refs/heads/"

/** 欄は NUL で終わり、作業ツリーの区切りは空の欄。`-z` 無しの出力は読めない。 */
export function parseWorktreePorcelain(output: string): readonly PorcelainWorktree[] {
  return output.split("\0\0").flatMap((record) => {
    const fields = record.split("\0")
    const path = fieldValue(fields, "worktree")
    if (path === undefined) return []
    const ref = fieldValue(fields, "branch")
    return [
      {
        path,
        ...(ref?.startsWith(BRANCH_REF_PREFIX) === true
          ? { branch: ref.slice(BRANCH_REF_PREFIX.length) }
          : {}),
        detached: hasField(fields, "detached"),
        locked: hasField(fields, "locked"),
        bare: hasField(fields, "bare"),
        prunable: hasField(fields, "prunable"),
      },
    ]
  })
}

function fieldValue(fields: readonly string[], name: string): string | undefined {
  return fields.find((field) => field.startsWith(`${name} `))?.slice(name.length + 1)
}

/** 値の無い欄と、理由つきの欄（`locked <理由>`）の両方に当たる。 */
function hasField(fields: readonly string[], name: string): boolean {
  return fields.some((field) => field === name || field.startsWith(`${name} `))
}
