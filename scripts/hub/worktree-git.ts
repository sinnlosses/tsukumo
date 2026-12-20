// 作業ツリーの口の git の実装と、作るときの選択肢・ブランチ名の読み方。呼ぶ外のコマンドは `git` と `pnpm` だけ。
// 作る手順は ADR 0160「作る手順」の正典どおり（fetch → worktree add --no-track → pnpm install）。

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { queryGit, queryGitAsync } from "../shared/git-query.ts"
import { ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import type { PreparationOutcome, PreparationReport } from "./room-slot.ts"
import type { CreationChoices, HubWorktrees, WorktreeCreation } from "./worktree-create.ts"
import { FALLBACK_DEFAULT_BRANCH, parseDefaultBranch } from "./worktree-state.ts"

/** `git fetch` と `git worktree add` の1回ごとの時間の上限。 */
const WORKTREE_GIT_TIMEOUT_MS = 120_000

/** `pnpm install` の時間の上限。 */
const WORKTREE_INSTALL_TIMEOUT_MS = 900_000

const LOCKFILE_NAME = "pnpm-lock.yaml"

const ORIGIN = "origin"

const REMOTE_BRANCH_PREFIX = `refs/remotes/${ORIGIN}/`

const LOCAL_BRANCH_PREFIX = "refs/heads/"

/** 準備で起こすコマンド。 */
type PreparingCommand = "git" | "pnpm"

type CommandResult = { readonly kind: "ok" } | { readonly kind: "failed"; readonly message: string }

/** git で作業ツリーを作る口。`origin` があれば fetch してから作り、印が立っていて `pnpm-lock.yaml` があれば依存を入れる。 */
export function createGitWorktrees(): HubWorktrees {
  return { create: createWorktree }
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
  const defaultBranch = parseDefaultBranch(
    queryGit(repositoryCwd, ["symbolic-ref", "--short", `${REMOTE_BRANCH_PREFIX}HEAD`], options) ??
      "",
  )
  return {
    localBranches: branchesUnder(names, LOCAL_BRANCH_PREFIX),
    remoteBranches: branchesUnder(names, REMOTE_BRANCH_PREFIX).filter((name) => name !== "HEAD"),
    hasOrigin: remotes.split("\n").includes(ORIGIN),
    defaultBranch: defaultBranch?.replace(`${ORIGIN}/`, "") ?? FALLBACK_DEFAULT_BRANCH,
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
  const git = { cwd: repositoryCwd, timeoutMs: WORKTREE_GIT_TIMEOUT_MS, report }
  const remotes = await queryGitAsync(repositoryCwd, ["remote"], { timeoutMs: ROOM_GIT_TIMEOUT_MS })
  if (remotes?.split("\n").includes(ORIGIN) === true) {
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
    report,
  })
  return installed.kind === "ok"
    ? { kind: "ready" }
    : { kind: "failed", reason: "setup", message: installed.message }
}

/**
 * コマンド1つを起こし、打った行と出力をそのままログへ書いて終わりを待つ。時間の上限か止める合図で止める。
 * git は資格情報を聞かずに失敗させる（標準入力が無いので、聞くと時間切れまで止まる）。
 */
function runCommand(
  command: PreparingCommand,
  args: readonly string[],
  options: {
    readonly cwd: string
    readonly timeoutMs: number
    readonly report: PreparationReport
  },
): Promise<CommandResult> {
  const { report } = options
  report.log(`$ ${[command, ...args].join(" ")}\n`)
  return new Promise((resolve) => {
    const stdout: string[] = []
    const stderr: string[] = []
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      signal: AbortSignal.any([report.signal, AbortSignal.timeout(options.timeoutMs)]),
    })
    for (const [stream, chunks] of [
      [child.stdout, stdout],
      [child.stderr, stderr],
    ] as const) {
      stream.setEncoding("utf8")
      stream.on("data", (chunk: string) => {
        chunks.push(chunk)
        report.log(chunk)
      })
    }
    child.once("error", (error) => {
      const message = report.signal.aborted
        ? "止めた"
        : error.name === "AbortError"
          ? `時間切れ（${String(options.timeoutMs / 1000)} 秒）で止めた`
          : errorMessage(error)
      report.log(`${message}\n`)
      resolve({ kind: "failed", message })
    })
    child.once("close", (code, signal) => {
      resolve(
        code === 0
          ? { kind: "ok" }
          : {
              kind: "failed",
              message:
                failureLine(stderr.join(""), stdout.join("")) ??
                (code === null ? `${String(signal)} で終わった` : `終了コード ${String(code)}`),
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
