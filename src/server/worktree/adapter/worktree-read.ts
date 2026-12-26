// リポジトリと作業ツリーの一覧を `git` と `tw` で読む。
// 1つのリポジトリが読めなくても、ほかのリポジトリの一覧は返す。

import { realpath } from "node:fs/promises"
import { basename, dirname } from "node:path"

import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { WorktreeCreation } from "../../../shared/worktree/worktree-creation.ts"
import type { WorktreeList, WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import { runGit } from "../../repository/adapter/git.ts"
import {
  type ListedWorktree,
  parseWorktreeList,
  worktreeListOf,
} from "../core/repository-worktree.ts"
import { attachLanes, parseLanes, type RegisteredLane } from "../core/worktree-lane.ts"
import { withRemovable } from "../core/worktree-removability.ts"
import { type CommandEnv, runCommand } from "./command-run.ts"

const LANES_TIMEOUT_MS = 5_000

/** tw がそのリポジトリを知らないときに出す1行目。 */
const UNKNOWN_REPOSITORY_LINE = "MISSING"

/** 打つ `tw`（パスか、PATH から引く名前）と、子へ渡す環境変数。 */
export type WorktreeTools = { readonly tw: string; readonly env: CommandEnv }

/** `cwd` のリポジトリの本体のチェックアウト。bare なら共通ディレクトリそのもの。git の外・失敗・時間切れは undefined。 */
export async function readRepositoryPath(cwd: string): Promise<string | undefined> {
  const outcome = await runGit(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  if (outcome.kind !== "output") {
    return undefined
  }
  const commonDirectory = await realpathOrSelf(outcome.stdout.trim())
  return basename(commonDirectory) === ".git" ? dirname(commonDirectory) : commonDirectory
}

/** git と tw からは分からない、サーバの側の事実。 */
type ServerFacts = {
  /** リポジトリの、作っている最中か失敗した作業ツリー。 */
  readonly creationsOf: (repositoryPath: string) => readonly WorktreeCreation[]
  /** サーバ自身のチェックアウトの根。 */
  readonly ownCheckout: string
  /** 利用者のホーム。 */
  readonly home: string
}

export async function readWorktreeList(
  repositoryPaths: readonly string[],
  sessions: readonly { readonly slot: SessionSlot; readonly cwd: string }[],
  tools: WorktreeTools,
  facts: ServerFacts,
): Promise<WorktreeList> {
  const [repositories, realSessions] = await Promise.all([
    Promise.all(repositoryPaths.map((path) => readRepository(path, tools, facts))),
    Promise.all(sessions.map(async ({ slot, cwd }) => ({ slot, cwd: await realpathOrSelf(cwd) }))),
  ])
  return { home: facts.home, ...worktreeListOf(repositories, realSessions) }
}

/** 消えた・読めないパスは書かれたまま返す。 */
export function realpathOrSelf(path: string): Promise<string> {
  return realpath(path).catch(() => path)
}

async function readRepository(
  path: string,
  tools: WorktreeTools,
  { creationsOf, ownCheckout }: ServerFacts,
): Promise<WorktreeRepository> {
  // git より先に写す。あとにすると、読むあいだに作り終えた作業ツリーがどちらにも載らない。
  const creations = creationsOf(path)
  const [worktrees, lanes] = await Promise.all([readWorktrees(path), readLanes(path, tools)])
  return withRemovable(
    {
      name: basename(path),
      path,
      worktrees: attachLanes(worktrees, lanes ?? []),
      lanesReadable: lanes !== undefined,
      creations,
    },
    ownCheckout,
  )
}

/** 失敗と時間切れは空。 */
async function readWorktrees(repositoryPath: string): Promise<readonly ListedWorktree[]> {
  const outcome = await runGit(repositoryPath, ["worktree", "list", "--porcelain", "-z"])
  return outcome.kind === "output"
    ? Promise.all(
        parseWorktreeList(outcome.stdout).map(async (worktree) => ({
          ...worktree,
          path: await realpathOrSelf(worktree.path),
        })),
      )
    : []
}

/** tw が無い・tw がそのリポジトリを知らないときは空。ほかの失敗と時間切れは undefined（読めない）。 */
async function readLanes(
  repositoryPath: string,
  { tw, env }: WorktreeTools,
): Promise<readonly RegisteredLane[] | undefined> {
  const outcome = await runCommand(tw, ["status", "--lanes"], {
    cwd: repositoryPath,
    env,
    timeoutMs: LANES_TIMEOUT_MS,
  })
  switch (outcome.kind) {
    case "output":
      return Promise.all(
        parseLanes(outcome.stdout).map(async (lane) => ({
          ...lane,
          worktree: await realpathOrSelf(lane.worktree),
          origin: await realpathOrSelf(lane.origin),
        })),
      )
    case "missing":
      return []
    case "failed":
      return outcome.stdout.split("\n")[0] === UNKNOWN_REPOSITORY_LINE ? [] : undefined
    case "timed-out":
    case "aborted":
      return undefined
  }
}
