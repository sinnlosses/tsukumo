// 作業ツリーを消す前の検査と、作業ツリー・ブランチの削除を `git` で打つ。読み方と条件の理由は ADR 0162。

import { createHash } from "node:crypto"
import { join } from "node:path"

import { isDefined } from "remeda"

import type {
  BranchInspection,
  UncommittedEntry,
  WorktreeGitInspection,
} from "../core/worktree-inspection.ts"
import { parseInitializedSubmodules, parseUncommittedEntries } from "../core/worktree-inspection.ts"
import type {
  RemovalOutcome,
  RemovalTarget,
  WorktreeRemoval,
} from "../core/worktree-removal-run.ts"
import { type CommandEnv, commandFailureText, runCommand } from "./command-run.ts"
import {
  hasOrigin,
  LOCAL_BRANCH_PREFIX,
  ORIGIN,
  readDefaultBranch,
  readGitText,
  refExists,
  REMOTE_BRANCH_PREFIX,
  withoutOrigin,
} from "./repository-branch.ts"

const INSPECT_TIMEOUT_MS = 5_000
const REMOVE_TIMEOUT_MS = 120_000

/** 1つ読めなくても、残りの検査は返す。fetch はしない。 */
export async function inspectWorktreeGit(
  target: RemovalTarget,
  env: CommandEnv,
): Promise<WorktreeGitInspection> {
  const { repository, path } = target
  const [defaultBranch, withOrigin] = await Promise.all([
    readDefaultBranch(repository).then(withoutOrigin),
    hasOrigin(repository),
  ])
  const defaultRefs = (
    await Promise.all(
      [`${LOCAL_BRANCH_PREFIX}${defaultBranch}`, `${REMOTE_BRANCH_PREFIX}${defaultBranch}`].map(
        async (ref) => ((await refExists(repository, ref)) ? ref : undefined),
      ),
    )
  ).filter(isDefined)
  const [uncommitted, commits, branch, submodules] = await Promise.all([
    inspectUncommitted(path),
    inspectCommits(path, defaultRefs, withOrigin),
    inspectBranch(target, defaultBranch, defaultRefs, env),
    inspectSubmodules(path),
  ])
  return { defaultBranch, uncommitted, commits, branch, submodules }
}

/** 本体のチェックアウトで消す。ブランチの削除を断られても、作業ツリーは消えたものとして返す。 */
export async function removeWorktreeGit(
  { repository, path, force, branch }: WorktreeRemoval,
  env: CommandEnv,
): Promise<RemovalOutcome> {
  const run = { cwd: repository, env, timeoutMs: REMOVE_TIMEOUT_MS }
  const removed = await runCommand(
    "git",
    ["worktree", "remove", ...(force ? ["--force"] : []), path],
    run,
  )
  if (removed.kind !== "output") {
    return { kind: "failed", message: commandFailureText("git worktree remove", removed) }
  }
  if (branch === undefined) {
    return { kind: "removed" }
  }
  const deleted = await runCommand("git", ["branch", "-d", branch], run)
  return deleted.kind === "output"
    ? { kind: "removed" }
    : { kind: "removed", branchRefusal: commandFailureText("git branch -d", deleted) }
}

async function inspectUncommitted(path: string): Promise<WorktreeGitInspection["uncommitted"]> {
  const output = await readGitText(path, ["status", "--porcelain", "--untracked-files=all", "-z"])
  if (output === undefined) {
    return { kind: "unreadable" }
  }
  const entries = parseUncommittedEntries(output)
  return { kind: "read", entries, digest: digestOf(entries) }
}

function digestOf(entries: readonly UncommittedEntry[]): string {
  const lines = entries.map(({ status, path }) => `${status}\0${path}`).toSorted()
  return createHash("sha256").update(lines.join("\0\0")).digest("hex")
}

async function inspectCommits(
  path: string,
  defaultRefs: readonly string[],
  withOrigin: boolean,
): Promise<WorktreeGitInspection["commits"]> {
  if (defaultRefs.length === 0) {
    return { kind: "unreadable" }
  }
  const outsideDefault = ["HEAD", "--not", ...defaultRefs]
  const ahead = await countCommits(path, outsideDefault)
  const unpushed = withOrigin
    ? await countCommits(path, [...outsideDefault, `--remotes=${ORIGIN}`])
    : undefined
  return ahead === undefined || (withOrigin && unpushed === undefined)
    ? { kind: "unreadable" }
    : { kind: "read", ahead, unpushed }
}

/** 既定のブランチの手元と origin のどちらかに含まれていれば、マージ済み。 */
async function inspectBranch(
  { repository, path, branch: name }: RemovalTarget,
  defaultBranch: string,
  defaultRefs: readonly string[],
  env: CommandEnv,
): Promise<BranchInspection> {
  if (name === undefined) {
    const count = await countCommits(path, ["HEAD", "--not", "--branches", "--remotes"])
    return {
      kind: "detached",
      orphans: count === undefined ? { kind: "unreadable" } : { kind: "read", count },
    }
  }
  if (name === defaultBranch) {
    return { kind: "default", name }
  }
  const isInside = (base: string): Promise<boolean | undefined> =>
    isAncestor(repository, `${LOCAL_BRANCH_PREFIX}${name}`, base, env)
  const [inDefaults, inHead] = await Promise.all([
    Promise.all(defaultRefs.map(isInside)),
    isInside("HEAD"),
  ])
  const base = defaultRefs[inDefaults.indexOf(true)]
  if (base !== undefined) {
    return { kind: "merged", name, base: shortNameOf(base), inHead: inHead === true }
  }
  return defaultRefs.length > 0 && inDefaults.every((inside) => inside === false)
    ? { kind: "unmerged", name }
    : { kind: "unreadable", name }
}

async function inspectSubmodules(path: string): Promise<WorktreeGitInspection["submodules"]> {
  const status = await readGitText(path, ["submodule", "status", "--recursive"])
  if (status === undefined) {
    return { kind: "unreadable" }
  }
  const submodules = await Promise.all(
    parseInitializedSubmodules(status).map(async (submodule) => ({
      path: submodule,
      count: await countCommits(join(path, submodule), [
        "HEAD",
        "--branches",
        "--not",
        "--remotes",
      ]),
    })),
  )
  const counted = submodules.flatMap(({ path: submodule, count }) =>
    count === undefined ? [] : [{ path: submodule, count }],
  )
  return counted.length < submodules.length
    ? { kind: "unreadable" }
    : {
        kind: "read",
        initialized: counted.length,
        unpushed: counted.filter(({ count }) => count > 0),
      }
}

/** `git merge-base --is-ancestor` は、終了コード 0 が真、1 が偽。ほかは読めない（undefined）。 */
async function isAncestor(
  cwd: string,
  ref: string,
  base: string,
  env: CommandEnv,
): Promise<boolean | undefined> {
  const outcome = await runCommand("git", ["merge-base", "--is-ancestor", ref, base], {
    cwd,
    env,
    timeoutMs: INSPECT_TIMEOUT_MS,
  })
  if (outcome.kind === "output") {
    return true
  }
  return outcome.kind === "failed" && outcome.exitCode === 1 ? false : undefined
}

async function countCommits(
  cwd: string,
  revisions: readonly string[],
): Promise<number | undefined> {
  const output = (await readGitText(cwd, ["rev-list", "--count", ...revisions]))?.trim()
  return output !== undefined && /^\d+$/u.test(output) ? Number(output) : undefined
}

function shortNameOf(ref: string): string {
  return ref.startsWith(LOCAL_BRANCH_PREFIX)
    ? ref.slice(LOCAL_BRANCH_PREFIX.length)
    : `${ORIGIN}/${ref.slice(REMOTE_BRANCH_PREFIX.length)}`
}
