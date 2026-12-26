// リポジトリのブランチと origin を `git` で読む。

import { runGit } from "../../repository/adapter/git.ts"
import type { RepositoryBranches } from "../core/worktree-creation-choice.ts"
import { defaultBranchOf } from "../core/worktree-state-text.ts"

export const ORIGIN = "origin"
export const LOCAL_BRANCH_PREFIX = "refs/heads/"
export const REMOTE_BRANCH_PREFIX = `refs/remotes/${ORIGIN}/`

/** `git` の標準出力。失敗と時間切れは undefined。 */
export async function readGitText(
  cwd: string,
  args: readonly string[],
): Promise<string | undefined> {
  const outcome = await runGit(cwd, args)
  return outcome.kind === "output" ? outcome.stdout : undefined
}

/** 既定のブランチ。origin が覚えていれば `origin/<名前>`、無ければ手元の `main`。 */
export async function readDefaultBranch(cwd: string): Promise<string> {
  const output = await readGitText(cwd, ["symbolic-ref", "--short", `${REMOTE_BRANCH_PREFIX}HEAD`])
  return defaultBranchOf(output ?? "")
}

export function withoutOrigin(branch: string): string {
  const prefix = `${ORIGIN}/`
  return branch.startsWith(prefix) ? branch.slice(prefix.length) : branch
}

/** 手元と origin のブランチ。git の外・失敗・時間切れは undefined。 */
export async function readRepositoryBranches(
  repositoryPath: string,
): Promise<RepositoryBranches | undefined> {
  const [refs, defaultBranch] = await Promise.all([
    readGitText(repositoryPath, [
      "for-each-ref",
      "--format=%(refname)",
      LOCAL_BRANCH_PREFIX,
      REMOTE_BRANCH_PREFIX,
    ]),
    readDefaultBranch(repositoryPath),
  ])
  if (refs === undefined) {
    return undefined
  }
  const names = refs.split("\n")
  return {
    local: branchesUnder(names, LOCAL_BRANCH_PREFIX),
    remote: branchesUnder(names, REMOTE_BRANCH_PREFIX).filter((name) => name !== "HEAD"),
    defaultBranch: withoutOrigin(defaultBranch),
  }
}

export async function hasOrigin(repositoryPath: string): Promise<boolean> {
  const remotes = await readGitText(repositoryPath, ["remote"])
  return remotes?.split("\n").includes(ORIGIN) === true
}

/** `git check-ref-format --branch` に通り、展開せずに同じ名前が返るか（`@{-1}` のような書き方を断る）。 */
export async function isBranchName(name: string, cwd: string): Promise<boolean> {
  const output = await readGitText(cwd, ["check-ref-format", "--branch", name])
  return output?.trim() === name
}

export async function refExists(repositoryPath: string, ref: string): Promise<boolean> {
  const commit = await readGitText(repositoryPath, ["rev-parse", "--verify", "--quiet", ref])
  return commit !== undefined
}

function branchesUnder(names: readonly string[], prefix: string): readonly string[] {
  return names.flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []))
}
