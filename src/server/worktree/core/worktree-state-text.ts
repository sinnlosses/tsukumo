// 作業ツリーの様子の、git の出力の読み方と、行に出す字の組み方。

export type WorktreeProgress = {
  /** HEAD にだけあるコミットの数。 */
  readonly ahead: number
  /** 既定のブランチにだけあるコミットの数。 */
  readonly behind: number
  readonly uncommitted: number
  readonly tasks: readonly string[]
}

const FALLBACK_DEFAULT_BRANCH = "main"

/** `git symbolic-ref --short refs/remotes/origin/HEAD`（`origin/main`）の出力。origin が無ければ手元の `main`。 */
export function defaultBranchOf(output: string): string {
  const name = output.trim()
  return name === "" ? FALLBACK_DEFAULT_BRANCH : name
}

/** `git rev-list --left-right --count HEAD...<既定>`（`<ahead>\t<behind>`）の出力。 */
export function parseAheadBehind(
  output: string,
): Pick<WorktreeProgress, "ahead" | "behind"> | undefined {
  const match = /^(\d+)\s+(\d+)\s*$/u.exec(output)
  return match === null ? undefined : { ahead: Number(match[1]), behind: Number(match[2]) }
}

/** `git status --porcelain` の行数。 */
export function countPorcelainLines(output: string): number {
  return output.split("\n").filter((line) => line !== "").length
}

/** `↑3 ↓1・未コミット 5・<タスク ID>`。0 件の項は出さない。 */
export function worktreeStateTextOf(progress: WorktreeProgress): string {
  const { ahead, behind, uncommitted, tasks } = progress
  const difference = [
    ...(ahead > 0 ? [`↑${String(ahead)}`] : []),
    ...(behind > 0 ? [`↓${String(behind)}`] : []),
  ]
  return [
    difference.join(" "),
    uncommitted > 0 ? `未コミット ${String(uncommitted)}` : "",
    tasks.join(" "),
  ]
    .filter((part) => part !== "")
    .join("・")
}
