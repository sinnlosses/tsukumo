// 作業ツリーの様子を `git` と `tw` で読む。1つの作業ツリーが読めなくても、ほかの様子は返す。

import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import type { WorktreeState } from "../../../shared/worktree/worktree-state.ts"
import { claimsSchema } from "../../usage/adapter/tw-claim-list.ts"
import type { ClaimedTaskMemory } from "../core/claimed-task-memory.ts"
import {
  countPorcelainLines,
  parseAheadBehind,
  worktreeStateTextOf,
} from "../core/worktree-state-text.ts"
import { runCommand } from "./command-run.ts"
import { readDefaultBranch, readGitText } from "./repository-branch.ts"
import type { WorktreeTools } from "./worktree-read.ts"

const CLAIMS_TIMEOUT_MS = 5_000

export function readWorktreeStates(
  paths: readonly string[],
  tools: WorktreeTools,
  claimedTasks: ClaimedTaskMemory,
): Promise<readonly WorktreeState[]> {
  return Promise.all(paths.map((path) => readWorktreeState(path, tools, claimedTasks)))
}

/** git が1つでも失敗・時間切れか、tw が時間切れなら `unreadable`。 */
async function readWorktreeState(
  path: string,
  tools: WorktreeTools,
  claimedTasks: ClaimedTaskMemory,
): Promise<WorktreeState> {
  // git を待たずに始める。同じ `.beads` を見る作業ツリーの印の読みが重なり、1回で済む。
  const tasksRead = claimedTasks(path, () => readClaimedTasks(path, tools))
  const base = await readDefaultBranch(path)
  const [counts, status, tasks] = await Promise.all([
    readGitText(path, ["rev-list", "--left-right", "--count", `HEAD...${base}`]),
    readGitText(path, ["status", "--porcelain"]),
    tasksRead,
  ])
  const difference = parseAheadBehind(counts ?? "")
  if (difference === undefined || status === undefined || tasks === undefined) {
    return { kind: "unreadable", path }
  }
  const uncommitted = countPorcelainLines(status)
  return { kind: "read", path, text: worktreeStateTextOf({ ...difference, uncommitted, tasks }) }
}

/** 時間切れだけが undefined（読めない）。tw が無い・失敗した・出力の形が違うときは、着手が無いのと同じ空にする。 */
async function readClaimedTasks(
  cwd: string,
  { tw, env }: WorktreeTools,
): Promise<readonly string[] | undefined> {
  const outcome = await runCommand(tw, ["status", "--claims"], {
    cwd,
    env,
    timeoutMs: CLAIMS_TIMEOUT_MS,
  })
  switch (outcome.kind) {
    case "output":
      return parseJsonWith(claimsSchema, outcome.stdout)?.claims.map(({ task }) => task) ?? []
    case "missing":
    case "failed":
      return []
    case "timed-out":
    case "aborted":
      return undefined
  }
}
