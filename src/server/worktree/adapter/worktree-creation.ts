// 作業ツリーを作る材料を読み、`git` と `pnpm` で作る。手順の理由は ADR 0160。

import { lstat, readdir } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { isDefined } from "remeda"

import type {
  CreateWorktreeRequest,
  CreationChoice,
  CreationStep,
} from "../../../shared/worktree/worktree-creation.ts"
import type { WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import {
  creationChoiceOf,
  type CreationFacts,
  type PlacedWorktree,
  worktreeParentOf,
} from "../core/worktree-creation-choice.ts"
import type { CreationOutcome, CreationPlan } from "../core/worktree-creation-run.ts"
import {
  type CommandEnv,
  commandFailureText,
  type CommandOutcome,
  runCommand,
} from "./command-run.ts"
import {
  hasOrigin,
  isBranchName,
  LOCAL_BRANCH_PREFIX,
  ORIGIN,
  readRepositoryBranches,
  refExists,
  REMOTE_BRANCH_PREFIX,
} from "./repository-branch.ts"

const GIT_TIMEOUT_MS = 120_000
const INSTALL_TIMEOUT_MS = 900_000

const LOCKFILE_NAME = "pnpm-lock.yaml"

/** 作れるリポジトリだけの、欄の既定と選択肢。 */
export async function readCreationChoices(
  repositories: readonly WorktreeRepository[],
): Promise<readonly CreationChoice[]> {
  return (await Promise.all(repositories.map(readCreationChoice))).filter(isDefined)
}

/** 頼みを受けるかを決める材料。置き場の親が分からない（作業ツリーを読めない）リポジトリなら undefined。 */
export async function readCreationFacts(
  request: CreateWorktreeRequest,
  repository: WorktreeRepository,
): Promise<CreationFacts | undefined> {
  const worktrees = repository.worktrees.map(placedWorktreeOf)
  const parent = worktreeParentOf(repository.name, worktrees)
  if (parent === undefined) {
    return undefined
  }
  const place = join(parent, request.name)
  const [nameUsable, branchUsable, branches, placeExists] = await Promise.all([
    isBranchName(request.name, repository.path),
    isBranchName(request.branch, repository.path),
    readRepositoryBranches(repository.path),
    pathExists(place),
  ])
  return {
    nameUsable,
    branchUsable,
    branches,
    worktreeNames: worktrees.map(({ name }) => name),
    place,
    placeExists,
  }
}

/** 失敗しても作りかけの作業ツリーは消さない。`signal` が鳴ったら、走っているコマンドを止める。 */
export async function createWorktree(
  plan: CreationPlan,
  options: {
    readonly env: CommandEnv
    readonly signal: AbortSignal
    readonly onStep: (step: CreationStep) => void
  },
): Promise<CreationOutcome> {
  const { repository, place, branch, base } = plan
  const run = { env: { ...options.env, GIT_TERMINAL_PROMPT: "0" }, signal: options.signal }
  const git = (args: readonly string[]): Promise<CommandOutcome> =>
    runCommand("git", args, { ...run, cwd: repository, timeoutMs: GIT_TIMEOUT_MS })

  if (await hasOrigin(repository)) {
    options.onStep("fetch")
    const fetched = await git(["fetch", ORIGIN])
    if (fetched.kind !== "output") {
      return notCreated(commandFailureText("git fetch", fetched))
    }
  }
  options.onStep("add")
  const remoteBase = `${REMOTE_BRANCH_PREFIX}${base}`
  const start = (await refExists(repository, remoteBase))
    ? remoteBase
    : `${LOCAL_BRANCH_PREFIX}${base}`
  const added = await git(["worktree", "add", "--no-track", "-b", branch, place, start])
  if (added.kind !== "output") {
    return notCreated(commandFailureText("git worktree add", added))
  }
  if (!plan.install || !(await pathExists(join(place, LOCKFILE_NAME)))) {
    return { kind: "created" }
  }
  options.onStep("install")
  const installed = await runCommand("pnpm", ["install", "--frozen-lockfile"], {
    ...run,
    cwd: place,
    timeoutMs: INSTALL_TIMEOUT_MS,
  })
  return installed.kind === "output"
    ? { kind: "created" }
    : {
        kind: "failed",
        message: `依存を入れられなかった。作業ツリーは残した（${commandFailureText("pnpm install", installed)}）`,
      }
}

async function readCreationChoice(
  repository: WorktreeRepository,
): Promise<CreationChoice | undefined> {
  const { name, path, creations } = repository
  const worktrees = repository.worktrees.map(placedWorktreeOf)
  const parent = worktreeParentOf(name, worktrees)
  if (parent === undefined) {
    return undefined
  }
  const [branches, existingNames, hasLockfile] = await Promise.all([
    readRepositoryBranches(path),
    // 親を読めなければ既定の名前が重なりうるだけで、作る頼みを受けるときに置き場を確かめる
    readdir(parent).catch(() => []),
    pathExists(join(path, LOCKFILE_NAME)),
  ])
  return branches === undefined
    ? undefined
    : creationChoiceOf({
        repository: { name, path },
        worktrees,
        branches,
        takenNames: [...existingNames, ...creations.map((creation) => creation.name)],
        hasLockfile,
      })
}

function notCreated(reason: string): CreationOutcome {
  return { kind: "failed", message: `作業ツリーを作れなかった（${reason}）` }
}

function placedWorktreeOf({ path }: { readonly path: string }): PlacedWorktree {
  return { name: basename(path), directory: dirname(path) }
}

/** 指す先の無い symlink も、あるものとして数える。 */
function pathExists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false,
  )
}
