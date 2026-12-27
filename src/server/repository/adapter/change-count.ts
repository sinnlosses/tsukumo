// 変更のラベルを数えるための git の口（`ChangeCountGit`）を、作業ディレクトリ1つに向けて作る。
// 打つのは `rev-parse HEAD`・`merge-base --is-ancestor`・`diff --numstat`・`log`・`show --numstat` と、その `--name-status` 版だけで、出力は数えずに返す。
// `git diff --numstat <HEAD>` は未追跡のファイルを出さないので、それは数えない。

import type {
  ChangeCountGit,
  CommitListOutput,
  GitHead,
  NumstatOutput,
} from "../core/change-count-git.ts"
import { runGit } from "./git.ts"

const NUMSTAT_OPTIONS = ["--numstat"] as const
const NAME_STATUS_OPTIONS = ["--name-status", "--no-renames"] as const

export function changeCountGitOf(cwd: string): ChangeCountGit {
  return {
    readHead: () => readHead(cwd),
    diffNumstatSince: (head) => diffSince(cwd, head, NUMSTAT_OPTIONS),
    commitsSince: (head) => commitsSince(cwd, head),
    numstatOfCommit: (sha) => showCommit(cwd, sha, NUMSTAT_OPTIONS),
    nameStatusSince: (head) => diffSince(cwd, head, NAME_STATUS_OPTIONS),
    nameStatusOfCommit: (sha) => showCommit(cwd, sha, NAME_STATUS_OPTIONS),
  }
}

/** いまの HEAD のコミット。読めなければ undefined。 */
export async function readHeadSha(cwd: string): Promise<string | undefined> {
  const head = await readHead(cwd)
  return head.kind === "known" ? head.sha : undefined
}

/** HEAD が `sha` より先へ進んだか。枝を替えて祖先でなくなったときと読めないときは false。 */
export async function isHeadAheadOf(cwd: string, sha: string): Promise<boolean> {
  const head = await readHeadSha(cwd)
  return head !== undefined && head !== sha && (await isAncestorOfHead(cwd, sha))
}

async function readHead(cwd: string): Promise<GitHead> {
  const outcome = await runGit(cwd, ["rev-parse", "--verify", "HEAD"])
  const sha = outcome.kind === "output" ? outcome.stdout.trim() : ""
  return sha === "" ? { kind: "unknown" } : { kind: "known", sha }
}

/** 記録した HEAD がいまの HEAD の祖先のときだけ差分を出す（`--is-ancestor` は祖先でないと非0で、打てないときと同じ `failed` になる）。 */
async function diffSince(
  cwd: string,
  head: string,
  options: readonly string[],
): Promise<NumstatOutput> {
  if (!(await isAncestorOfHead(cwd, head))) {
    return { kind: "unavailable" }
  }
  const diff = await runGit(cwd, ["diff", ...options, head, "--"])
  return diff.kind === "output" ? { kind: "output", text: diff.stdout } : { kind: "unavailable" }
}

async function commitsSince(cwd: string, head: string): Promise<CommitListOutput> {
  if (!(await isAncestorOfHead(cwd, head))) {
    return { kind: "unavailable" }
  }
  const log = await runGit(cwd, ["log", "--format=%H%x09%s", `${head}..HEAD`, "--"])
  if (log.kind !== "output") {
    return { kind: "unavailable" }
  }
  const commits = log.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const separator = line.indexOf("\t")
      return { sha: line.slice(0, separator), subject: line.slice(separator + 1) }
    })
  return { kind: "output", commits }
}

async function showCommit(
  cwd: string,
  sha: string,
  options: readonly string[],
): Promise<NumstatOutput> {
  const show = await runGit(cwd, ["show", ...options, "--format=", sha, "--"])
  return show.kind === "output" ? { kind: "output", text: show.stdout } : { kind: "unavailable" }
}

async function isAncestorOfHead(cwd: string, sha: string): Promise<boolean> {
  const ancestor = await runGit(cwd, ["merge-base", "--is-ancestor", sha, "HEAD"])
  return ancestor.kind === "output"
}
