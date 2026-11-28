// 直近の commit の日と、その commit が触ったファイル（`cwd` からの相対）を1回の `git log` で読む。

import { runGit } from "./git.ts"

/** commit 1件。`date` は YYYY-MM-DD。 */
export type RecentCommit = {
  readonly date: string
  readonly paths: readonly string[]
}

const RECORD_SEPARATOR = "\u001e"

/** 読めた回は `read`、数えられなかった回（失敗・時間切れ）は `uncounted`。 */
export type RecentCommitLog =
  | { readonly kind: "read"; readonly commits: readonly RecentCommit[] }
  | { readonly kind: "uncounted" }

/** `since` 以降の commit を新しい順に返す。 */
export async function listRecentCommits(cwd: string, since: string): Promise<RecentCommitLog> {
  return readCommitLog(cwd, [`--since=${since}`])
}

/** 基準が今の HEAD の祖先でないときは `not-ancestor`（基準が消えたときを含む）。 */
export type CommitsSinceBase = RecentCommitLog | { readonly kind: "not-ancestor" }

/** `base` の次から今の HEAD までの commit を新しい順に返す。`base` が HEAD と同じなら空。 */
export async function listCommitsSince(cwd: string, base: string): Promise<CommitsSinceBase> {
  const head = await readHeadCommit(cwd)
  if (head.kind !== "read") {
    return { kind: "uncounted" }
  }
  const ancestry = await runGit(cwd, ["merge-base", "--is-ancestor", base, "HEAD"])
  if (ancestry.kind === "timed-out") {
    return { kind: "uncounted" }
  }
  if (ancestry.kind === "failed") {
    return { kind: "not-ancestor" }
  }
  return readCommitLog(cwd, [`${base}..HEAD`])
}

/** 今の HEAD の commit（SHA）。読めなかったとき（git でない・commit が無い・時間切れ）は `uncounted`。 */
export async function readHeadCommit(
  cwd: string,
): Promise<{ readonly kind: "read"; readonly sha: string } | { readonly kind: "uncounted" }> {
  const outcome = await runGit(cwd, ["rev-parse", "--verify", "HEAD"])
  if (outcome.kind !== "output" || outcome.stdout.trim() === "") {
    return { kind: "uncounted" }
  }
  return { kind: "read", sha: outcome.stdout.trim() }
}

async function readCommitLog(cwd: string, range: readonly string[]): Promise<RecentCommitLog> {
  const outcome = await runGit(cwd, [
    "-c",
    "core.quotePath=false",
    "log",
    ...range,
    "--relative",
    "--no-renames",
    "--name-only",
    "--format=%x1e%cs",
  ])
  if (outcome.kind !== "output") {
    return { kind: "uncounted" }
  }
  const commits = outcome.stdout
    .split(RECORD_SEPARATOR)
    .filter((record) => record.trim() !== "")
    .map((record) => {
      const [date = "", ...lines] = record.split("\n")
      return { date: date.trim(), paths: lines.filter((line) => line.trim() !== "") }
    })
  return { kind: "read", commits }
}
