// 作業ツリーの口の git の実装と、作るときの選択肢・ブランチ名の読み方。呼ぶ外のコマンドは `git` と `pnpm` だけ。
// 作る手順は ADR 0160「作る手順」、消す手順は ADR 0162「消す手順」の正典どおり。

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { queryGit, queryGitAsync } from "../shared/git-query.ts"
import { ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import type { PreparationOutcome, PreparationReport } from "./room-slot.ts"
import type { CreationChoices, HubWorktrees, WorktreeCreation } from "./worktree-create.ts"
import {
  type BranchInspection,
  parsePorcelainEntries,
  parseSubmoduleStatus,
  type WorktreeGitInspection,
  type WorktreeTarget,
} from "./worktree-inspect.ts"
import type { WorktreeRemoval, WorktreeRemovalOutcome } from "./worktree-remove.ts"
import { FALLBACK_DEFAULT_BRANCH, parseDefaultBranch } from "./worktree-state.ts"

/** `git fetch` と `git worktree add`・`git branch -d` の1回ごとの時間の上限。 */
const WORKTREE_GIT_TIMEOUT_MS = 120_000

/** `git worktree remove` の時間の上限。 */
const WORKTREE_REMOVE_TIMEOUT_MS = 120_000

/** 消す前の検査で打つ git の1回ごとの時間の上限。 */
const INSPECT_GIT_TIMEOUT_MS = 5000

/** `pnpm install` の時間の上限。 */
const WORKTREE_INSTALL_TIMEOUT_MS = 900_000

const LOCKFILE_NAME = "pnpm-lock.yaml"

const ORIGIN = "origin"

const REMOTE_BRANCH_PREFIX = `refs/remotes/${ORIGIN}/`

const LOCAL_BRANCH_PREFIX = "refs/heads/"

const DEFAULT_BRANCH_ARGS = ["symbolic-ref", "--short", `${REMOTE_BRANCH_PREFIX}HEAD`] as const

/** 準備で起こすコマンド。 */
type PreparingCommand = "git" | "pnpm"

/** `code` は終わったときの終了コード（起こせなかった・止めた・合図で終わったときは無い）。 */
type CommandResult =
  | { readonly kind: "ok" }
  | { readonly kind: "failed"; readonly message: string; readonly code?: number }

/**
 * git で作業ツリーを扱う口。作るときは `origin` があれば fetch してから作り、印が立っていて `pnpm-lock.yaml` があれば依存を入れる。
 * 検査と消すときは fetch しない。
 */
export function createGitWorktrees(): HubWorktrees {
  return { create: createWorktree, inspect: inspectWorktree, remove: removeWorktree }
}

/**
 * リポジトリの手元と origin のブランチ・origin の有無・既定のブランチ・本体のチェックアウトの根の `pnpm-lock.yaml` の有無。
 * git の外・失敗・時間切れは undefined。
 */
export function readCreationChoices(repositoryCwd: string): CreationChoices | undefined {
  const options = { timeoutMs: ROOM_GIT_TIMEOUT_MS }
  const refs = queryGit(
    repositoryCwd,
    ["for-each-ref", "--format=%(refname)", LOCAL_BRANCH_PREFIX, REMOTE_BRANCH_PREFIX],
    options,
  )
  const remotes = queryGit(repositoryCwd, ["remote"], options)
  if (refs === undefined || remotes === undefined) {
    return undefined
  }
  const names = refs.split("\n")
  return {
    localBranches: branchesUnder(names, LOCAL_BRANCH_PREFIX),
    remoteBranches: branchesUnder(names, REMOTE_BRANCH_PREFIX).filter((name) => name !== "HEAD"),
    hasOrigin: hasOrigin(remotes),
    defaultBranch: defaultBranchName(queryGit(repositoryCwd, DEFAULT_BRANCH_ARGS, options)),
    hasLockfile: existsSync(join(repositoryCwd, LOCKFILE_NAME)),
  }
}

/** `git check-ref-format --branch` に通り、展開せずに同じ名前が返るか（`@{-1}` のような書き方を断る）。 */
export function isBranchName(name: string, cwd: string): boolean {
  const output = queryGit(cwd, ["check-ref-format", "--branch", name], {
    timeoutMs: ROOM_GIT_TIMEOUT_MS,
  })
  return output?.trim() === name
}

async function createWorktree(
  creation: WorktreeCreation,
  report: PreparationReport,
): Promise<PreparationOutcome> {
  const { repositoryCwd } = creation
  const logged = { log: report.log, signal: report.signal }
  const git = { cwd: repositoryCwd, timeoutMs: WORKTREE_GIT_TIMEOUT_MS, ...logged }
  const remotes = await queryGitAsync(repositoryCwd, ["remote"], { timeoutMs: ROOM_GIT_TIMEOUT_MS })
  if (hasOrigin(remotes)) {
    const fetched = await runCommand("git", ["fetch", ORIGIN], git)
    if (fetched.kind === "failed") {
      return { kind: "failed", reason: "worktree", message: fetched.message }
    }
  }
  const remoteBase = `${REMOTE_BRANCH_PREFIX}${creation.base}`
  const start =
    (await queryGitAsync(repositoryCwd, ["rev-parse", "--verify", "--quiet", remoteBase], {
      timeoutMs: ROOM_GIT_TIMEOUT_MS,
    })) === undefined
      ? `${LOCAL_BRANCH_PREFIX}${creation.base}`
      : remoteBase
  const added = await runCommand(
    "git",
    ["worktree", "add", "--no-track", "-b", creation.branch, creation.place, start],
    git,
  )
  if (added.kind === "failed") {
    return { kind: "failed", reason: "worktree", message: added.message }
  }
  if (!creation.install || !existsSync(join(creation.place, LOCKFILE_NAME))) {
    return { kind: "ready" }
  }
  report.step("setup")
  const installed = await runCommand("pnpm", ["install", "--frozen-lockfile"], {
    cwd: creation.place,
    timeoutMs: WORKTREE_INSTALL_TIMEOUT_MS,
    ...logged,
  })
  return installed.kind === "ok"
    ? { kind: "ready" }
    : { kind: "failed", reason: "setup", message: installed.message }
}

/** 検査の git は並べて打ち、1つ読めなくても残りの検査は返す。 */
async function inspectWorktree(target: WorktreeTarget): Promise<WorktreeGitInspection> {
  const { repositoryCwd, path } = target
  const [defaultOutput, remotes] = await Promise.all([
    inspectGit(repositoryCwd, DEFAULT_BRANCH_ARGS),
    inspectGit(repositoryCwd, ["remote"]),
  ])
  const defaultBranch = defaultBranchName(defaultOutput)
  const candidates = [
    `${LOCAL_BRANCH_PREFIX}${defaultBranch}`,
    `${REMOTE_BRANCH_PREFIX}${defaultBranch}`,
  ]
  const found = await Promise.all(
    candidates.map((ref) => inspectGit(repositoryCwd, ["rev-parse", "--verify", "--quiet", ref])),
  )
  const defaultRefs = candidates.filter((_ref, index) => found[index] !== undefined)
  const [uncommitted, commits, branch, submodules] = await Promise.all([
    inspectGit(path, ["status", "--porcelain", "--untracked-files=all", "-z"]),
    inspectCommits(path, defaultRefs, hasOrigin(remotes)),
    inspectBranch(target, defaultBranch, defaultRefs),
    inspectSubmodules(path),
  ])
  return {
    defaultBranch,
    uncommitted:
      uncommitted === undefined
        ? { kind: "unreadable" }
        : { kind: "ok", entries: parsePorcelainEntries(uncommitted) },
    commits,
    branch,
    submodules,
  }
}

async function inspectCommits(
  path: string,
  defaultRefs: readonly string[],
  withOrigin: boolean,
): Promise<WorktreeGitInspection["commits"]> {
  if (defaultRefs.length === 0) {
    return { kind: "unreadable" }
  }
  const base = ["rev-list", "--count", "HEAD", "--not", ...defaultRefs]
  const [ahead, unpushed] = await Promise.all([
    inspectCount(path, base),
    withOrigin ? inspectCount(path, [...base, `--remotes=${ORIGIN}`]) : undefined,
  ])
  if (ahead === undefined || (withOrigin && unpushed === undefined)) {
    return { kind: "unreadable" }
  }
  return { kind: "ok", ahead, ...(unpushed === undefined ? {} : { unpushed }) }
}

/** 祖先かは既定の ref ごとに見て、どれかが祖先ならマージ済み（手元を先に見る）。 */
async function inspectBranch(
  target: WorktreeTarget,
  defaultBranch: string,
  defaultRefs: readonly string[],
): Promise<BranchInspection> {
  const { branch: name, repositoryCwd, path } = target
  if (name === undefined) {
    const orphans = await inspectCount(path, [
      "rev-list",
      "--count",
      "HEAD",
      "--not",
      "--branches",
      "--remotes",
    ])
    return {
      kind: "detached",
      orphans: orphans === undefined ? { kind: "unreadable" } : { kind: "ok", count: orphans },
    }
  }
  if (name === defaultBranch) {
    return { kind: "default", name }
  }
  const ref = `${LOCAL_BRANCH_PREFIX}${name}`
  const [ancestry, inHead] = await Promise.all([
    Promise.all(defaultRefs.map((base) => isAncestor(repositoryCwd, ref, base))),
    isAncestor(repositoryCwd, ref, "HEAD"),
  ])
  const mergedIndex = ancestry.indexOf(true)
  const base = defaultRefs[mergedIndex]
  if (base !== undefined) {
    return { kind: "merged", name, base: shortRef(base), inHead: inHead === true }
  }
  return defaultRefs.length > 0 && ancestry.every((answer) => answer === false)
    ? { kind: "unmerged", name }
    : { kind: "unreadable", name }
}

async function inspectSubmodules(path: string): Promise<WorktreeGitInspection["submodules"]> {
  const status = await inspectGit(path, ["submodule", "status", "--recursive"])
  if (status === undefined) {
    return { kind: "unreadable" }
  }
  const paths = parseSubmoduleStatus(status).flatMap((submodule) =>
    submodule.initialized ? [submodule.path] : [],
  )
  const counts = await Promise.all(
    paths.map((submodule) =>
      inspectCount(join(path, submodule), [
        "rev-list",
        "--count",
        "HEAD",
        "--branches",
        "--not",
        "--remotes",
      ]),
    ),
  )
  if (counts.includes(undefined)) {
    return { kind: "unreadable" }
  }
  return {
    kind: "ok",
    paths,
    unpushed: paths.flatMap((submodule, index) => {
      const count = counts[index] ?? 0
      return count > 0 ? [{ path: submodule, count }] : []
    }),
  }
}

/** `git merge-base --is-ancestor`。終了コード 0 は真、1 は偽、ほかは読めない（undefined）。 */
async function isAncestor(cwd: string, ref: string, base: string): Promise<boolean | undefined> {
  const result = await runCommand("git", ["merge-base", "--is-ancestor", ref, base], {
    cwd,
    timeoutMs: INSPECT_GIT_TIMEOUT_MS,
  })
  if (result.kind === "ok") {
    return true
  }
  return result.code === 1 ? false : undefined
}

function inspectGit(cwd: string, args: readonly string[]): Promise<string | undefined> {
  return queryGitAsync(cwd, args, { timeoutMs: INSPECT_GIT_TIMEOUT_MS })
}

async function inspectCount(cwd: string, args: readonly string[]): Promise<number | undefined> {
  const output = (await inspectGit(cwd, args))?.trim()
  return output !== undefined && /^\d+$/u.test(output) ? Number(output) : undefined
}

/** 本体のチェックアウトで消す。`-D` は打たない。 */
async function removeWorktree(removal: WorktreeRemoval): Promise<WorktreeRemovalOutcome> {
  const cwd = removal.repositoryCwd
  const removed = await runCommand(
    "git",
    ["worktree", "remove", ...(removal.force ? ["--force"] : []), removal.path],
    { cwd, timeoutMs: WORKTREE_REMOVE_TIMEOUT_MS },
  )
  if (removed.kind === "failed") {
    return { kind: "failed", message: removed.message }
  }
  if (removal.branch === undefined) {
    return { kind: "removed" }
  }
  const deleted = await runCommand("git", ["branch", "-d", removal.branch], {
    cwd,
    timeoutMs: WORKTREE_GIT_TIMEOUT_MS,
  })
  return deleted.kind === "ok"
    ? { kind: "removed" }
    : { kind: "removed", branchRefusal: deleted.message }
}

/** `git symbolic-ref --short refs/remotes/origin/HEAD` の出力から `origin/` を外した名前。読めなければ `main`。 */
function defaultBranchName(output?: string): string {
  return parseDefaultBranch(output ?? "")?.replace(`${ORIGIN}/`, "") ?? FALLBACK_DEFAULT_BRANCH
}

function hasOrigin(remotes?: string): boolean {
  return remotes?.split("\n").includes(ORIGIN) === true
}

function shortRef(ref: string): string {
  return ref.startsWith(LOCAL_BRANCH_PREFIX)
    ? ref.slice(LOCAL_BRANCH_PREFIX.length)
    : ref.slice("refs/remotes/".length)
}

/**
 * コマンド1つを起こし、`log` があれば打った行と出力をそのまま書いて終わりを待つ。時間の上限か止める合図で止める。
 * git は資格情報を聞かずに失敗させる（標準入力が無いので、聞くと時間切れまで止まる）。
 */
function runCommand(
  command: PreparingCommand,
  args: readonly string[],
  options: {
    readonly cwd: string
    readonly timeoutMs: number
    readonly log?: (text: string) => void
    readonly signal?: AbortSignal
  },
): Promise<CommandResult> {
  const { log, signal } = options
  log?.(`$ ${[command, ...args].join(" ")}\n`)
  return new Promise((resolve) => {
    const stdout: string[] = []
    const stderr: string[] = []
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      signal: AbortSignal.any([
        ...(signal === undefined ? [] : [signal]),
        AbortSignal.timeout(options.timeoutMs),
      ]),
    })
    for (const [stream, chunks] of [
      [child.stdout, stdout],
      [child.stderr, stderr],
    ] as const) {
      stream.setEncoding("utf8")
      stream.on("data", (chunk: string) => {
        chunks.push(chunk)
        log?.(chunk)
      })
    }
    child.once("error", (error) => {
      const message =
        signal?.aborted === true
          ? "止めた"
          : error.name === "AbortError"
            ? `時間切れ（${String(options.timeoutMs / 1000)} 秒）で止めた`
            : errorMessage(error)
      log?.(`${message}\n`)
      resolve({ kind: "failed", message })
    })
    child.once("close", (code, closeSignal) => {
      resolve(
        code === 0
          ? { kind: "ok" }
          : {
              kind: "failed",
              message:
                failureLine(stderr.join(""), stdout.join("")) ??
                (code === null
                  ? `${String(closeSignal)} で終わった`
                  : `終了コード ${String(code)}`),
              ...(code === null ? {} : { code }),
            },
      )
    })
  })
}

/**
 * 失敗の理由の1行。stderr の `fatal:`・`error:` で始まる最初の行、無ければ stderr の最後の空でない行、
 * それも無ければ stdout の最後の空でない行（pnpm は理由を stdout に出す）。
 */
function failureLine(stderr: string, stdout: string): string | undefined {
  const errorLines = nonEmptyLines(stderr)
  return (
    errorLines.find((line) => /^(?:fatal|error):/u.test(line)) ??
    errorLines.at(-1) ??
    nonEmptyLines(stdout).at(-1)
  )
}

function nonEmptyLines(text: string): readonly string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
}

function branchesUnder(names: readonly string[], prefix: string): readonly string[] {
  return names.flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []))
}
