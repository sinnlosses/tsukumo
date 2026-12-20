// 作業ツリーの様子を git と tw で読む。`git` と `tw` だけを呼び、1回ずつ時間の上限を持つ。

import { execFile } from "node:child_process"

import { queryGitAsync } from "../shared/git-query.ts"
import {
  countPorcelainLines,
  FALLBACK_DEFAULT_BRANCH,
  formatWorktreeState,
  parseAheadBehind,
  parseClaimedTasks,
  parseDefaultBranch,
  type WorktreeStateReading,
} from "./worktree-state.ts"

/** 作業ツリーごとに打つ git と tw の、1回ごとの時間の上限。 */
const STATE_GIT_TIMEOUT_MS = 5000

/** 作業ツリーの様子を並べて読む。 */
export function readWorktreeStates(
  paths: readonly string[],
): Promise<readonly WorktreeStateReading[]> {
  return Promise.all(paths.map((path) => readWorktreeState(path)))
}

/**
 * 着手中のタスクを `tw status --claims` から読む。時間切れだけが `undefined`。
 * tw を使っていない（`MISSING`）・tw が無い・出力が読めないときは、着手が無いのと同じ空にする。
 */
function readClaimedTasks(path: string): Promise<readonly string[] | undefined> {
  return new Promise((resolve) => {
    try {
      execFile(
        "tw",
        ["status", "--claims"],
        { cwd: path, timeout: STATE_GIT_TIMEOUT_MS, encoding: "utf8" },
        (error, stdout) => {
          if (error !== null && error.killed) {
            resolve(undefined)
            return
          }
          resolve(error === null ? (parseClaimedTasks(stdout) ?? []) : [])
        },
      )
    } catch {
      resolve([])
    }
  })
}

/** 作業ツリー `path` の様子の字。git の失敗・時間切れ、tw の時間切れなら `unreadable`。 */
async function readWorktreeState(path: string): Promise<WorktreeStateReading> {
  const options = { timeoutMs: STATE_GIT_TIMEOUT_MS }
  const base =
    parseDefaultBranch(
      (await queryGitAsync(
        path,
        ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
        options,
      )) ?? "",
    ) ?? FALLBACK_DEFAULT_BRANCH
  const [counts, status, tasks] = await Promise.all([
    queryGitAsync(path, ["rev-list", "--left-right", "--count", `HEAD...${base}`], options),
    queryGitAsync(path, ["status", "--porcelain"], options),
    readClaimedTasks(path),
  ])
  const aheadBehind = counts === undefined ? undefined : parseAheadBehind(counts)
  if (aheadBehind === undefined || status === undefined || tasks === undefined) {
    return { path, kind: "unreadable" }
  }
  return {
    path,
    kind: "ok",
    text: formatWorktreeState({ ...aheadBehind, uncommitted: countPorcelainLines(status), tasks }),
  }
}
