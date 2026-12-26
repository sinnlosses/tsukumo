// 作業ツリーの検査と、消す頼みの、検査し直し → 中のセッションを閉じる → もう一度検査 → 消す、の流れ。
// 消すあいだはずっと占有し、どこで止まっても作業ツリーを残す。

import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import type {
  InspectedSession,
  InspectWorktreeReply,
  RemoveWorktreeReply,
  RemoveWorktreeRequest,
  WorktreeInspection,
} from "../../../shared/worktree/worktree-removal.ts"
import { isInsideWorktree } from "./repository-worktree.ts"
import type { WorktreeActivities } from "./worktree-activity.ts"
import {
  blockOf,
  type WorktreeGitInspection,
  worktreeChecksOf,
  worktreeInspectionOf,
} from "./worktree-inspection.ts"
import { removalRefusalOf } from "./worktree-removability.ts"

/** 検査して消す作業ツリー。`repository` は本体のチェックアウトで、`branch` は detached HEAD では無い。 */
export type RemovalTarget = {
  readonly repository: string
  readonly path: string
  readonly branch?: string
}

/** 消す中身。`branch` は、作業ツリーのあとに `git branch -d` で消すブランチ。 */
export type WorktreeRemoval = {
  readonly repository: string
  readonly path: string
  readonly force: boolean
  readonly branch?: string
}

/** `branchRefusal` は `git branch -d` が断った理由の1行（ブランチは残っている）。 */
export type RemovalOutcome =
  | { readonly kind: "removed"; readonly branchRefusal?: string }
  | { readonly kind: "failed"; readonly message: string }

/** どの関数も投げない。 */
export type WorktreeRemovalPorts = {
  readonly activities: WorktreeActivities
  readonly readRepositories: () => Promise<readonly WorktreeRepository[]>
  /** サーバ自身のチェックアウトの根。 */
  readonly ownCheckout: string
  readonly inspectGit: (target: RemovalTarget) => Promise<WorktreeGitInspection>
  /** 開いている全セッション。`cwd` は realpath。 */
  readonly readSessions: () => Promise<readonly (InspectedSession & { readonly cwd: string })[]>
  /** 番号の件をレジストリから外して閉じ、閉じ終わりを返す。 */
  readonly closeSession: (slot: SessionSlot) => Promise<void>
  readonly closeTimeoutMs: number
  readonly remove: (removal: WorktreeRemoval) => Promise<RemovalOutcome>
}

type Inspected = {
  readonly git: WorktreeGitInspection
  readonly sessions: readonly InspectedSession[]
}

type RemovalDecision =
  | { readonly kind: "keep"; readonly reason: string }
  | { readonly kind: "remove"; readonly removal: WorktreeRemoval }

export async function inspectWorktree(
  path: string,
  ports: WorktreeRemovalPorts,
): Promise<InspectWorktreeReply> {
  const found = await findTarget(path, ports)
  return found.kind === "refused"
    ? found
    : { kind: "inspected", inspection: inspectionOf(await inspect(found.target, ports)) }
}

export async function removeWorktree(
  request: RemoveWorktreeRequest,
  ports: WorktreeRemovalPorts,
): Promise<RemoveWorktreeReply> {
  const found = await findTarget(request.path, ports)
  if (found.kind === "refused") {
    return kept(found.reason)
  }
  const release = ports.activities.occupyForRemoval(request.path)
  if (release === undefined) {
    return kept(
      "この作業ツリーは、セッションを起こす・作る・消すのどれかの途中。終わってから削除する",
    )
  }
  try {
    return await removeOccupied(found.target, request, ports)
  } finally {
    release()
  }
}

async function removeOccupied(
  target: RemovalTarget,
  request: RemoveWorktreeRequest,
  ports: WorktreeRemovalPorts,
): Promise<RemoveWorktreeReply> {
  const before = await inspect(target, ports)
  const first = decisionOf(target, before, request)
  if (first.kind === "keep") {
    return kept(first.reason, inspectionOf(before))
  }

  const closed = await settlesWithin(
    Promise.all(before.sessions.map(({ slot }) => ports.closeSession(slot))),
    ports.closeTimeoutMs,
  )
  // 閉じるあいだに書かれた変更と、残ったセッションを拾う。
  const after = await inspect(target, ports)
  if (!closed) {
    return kept("セッションが閉じ終わらなかったので消さなかった", inspectionOf(after))
  }
  const prefix = before.sessions.length === 0 ? "" : "セッションは閉じた。"
  const second = decisionOf(target, after, { ...request, seen: { ...request.seen, sessions: [] } })
  if (second.kind === "keep") {
    return kept(`${prefix}${second.reason}`, inspectionOf(after))
  }

  const outcome = await ports.remove(second.removal)
  return outcome.kind === "failed"
    ? kept(`${prefix}作業ツリーを消せなかった: ${outcome.message}`, inspectionOf(after))
    : { kind: "removed", notice: keptBranchNoticeOf(after.git, outcome.branchRefusal) }
}

async function findTarget(
  path: string,
  ports: WorktreeRemovalPorts,
): Promise<
  | { readonly kind: "found"; readonly target: RemovalTarget }
  | { readonly kind: "refused"; readonly reason: string }
> {
  for (const repository of await ports.readRepositories()) {
    const worktree = repository.worktrees.find((candidate) => candidate.path === path)
    if (worktree !== undefined) {
      const reason = removalRefusalOf(repository, worktree, ports.ownCheckout)
      return reason === undefined
        ? {
            kind: "found",
            target: { repository: repository.path, path, branch: worktree.branch },
          }
        : { kind: "refused", reason }
    }
  }
  return { kind: "refused", reason: `並べている作業ツリーでない: ${path}` }
}

async function inspect(target: RemovalTarget, ports: WorktreeRemovalPorts): Promise<Inspected> {
  const [git, sessions] = await Promise.all([ports.inspectGit(target), ports.readSessions()])
  return {
    git,
    sessions: sessions
      .filter(({ cwd }) => isInsideWorktree(target.path, cwd))
      .map(({ slot, status }) => ({ slot, status })),
  }
}

function inspectionOf({ git, sessions }: Inspected): WorktreeInspection {
  return worktreeInspectionOf(git, sessions)
}

/** 検査し直した結果で消すか。`force` は、同意を受けて捨てる変更か、初期化したサブモジュールがあるときだけ付ける。 */
function decisionOf(
  { repository, path }: RemovalTarget,
  { git, sessions }: Inspected,
  request: RemoveWorktreeRequest,
): RemovalDecision {
  const checks = worktreeChecksOf(git)
  const { discarded, digest } = checks.uncommitted
  const reason = blockOf(checks) ?? changeReasonOf({ discarded, digest, sessions }, request)
  return reason === undefined
    ? {
        kind: "remove",
        removal: {
          repository,
          path,
          force: discarded > 0 || checks.submodules.initialized > 0,
          branch: checks.branch.deleteAfter,
        },
      }
    : { kind: "keep", reason }
}

/** 画面が見た検査との食い違いか、捨てる同意が無いこと。どちらも無ければ undefined。 */
function changeReasonOf(
  found: {
    readonly discarded: number
    readonly digest: string
    readonly sessions: readonly InspectedSession[]
  },
  { seen, discard }: RemoveWorktreeRequest,
): string | undefined {
  if (found.digest !== seen.uncommittedDigest) {
    return `未コミットの変更が、検査のあとに変わった（${String(seen.uncommittedCount)} → ${String(found.discarded)} ファイル）。いまの検査の結果で確かめ直す`
  }
  if (found.discarded > 0 && !discard) {
    return `未コミットの変更（${String(found.discarded)} ファイル）を捨てる同意が無いので消さない`
  }
  if (sessionKeyOf(found.sessions) !== sessionKeyOf(seen.sessions)) {
    return "作業ツリーのセッションが、検査のあとに変わった。いまの検査の結果で確かめ直す"
  }
  return undefined
}

function sessionKeyOf(sessions: readonly InspectedSession[]): string {
  return sessions
    .map(({ slot, status }) => `${String(slot)}:${status}`)
    .toSorted()
    .join(",")
}

/** ブランチを残したときの知らせ。一緒に消したか、ブランチが無いときは undefined。 */
function keptBranchNoticeOf(
  { branch, defaultBranch }: WorktreeGitInspection,
  branchRefusal?: string,
): string | undefined {
  switch (branch.kind) {
    case "unmerged":
      return `ブランチ ${branch.name} は残した（${defaultBranch} にマージしていない）`
    case "default":
      return `ブランチ ${branch.name} は既定のブランチなので残した`
    case "unreadable":
      return `ブランチ ${branch.name} は残した（マージを確かめられなかった）`
    case "merged":
      return branchRefusal === undefined
        ? undefined
        : `ブランチ ${branch.name} は残した（git branch -d が断った: ${branchRefusal}）`
    case "detached":
      return undefined
  }
}

async function settlesWithin(work: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  const timeout = Promise.withResolvers<boolean>()
  const timer = setTimeout(() => {
    timeout.resolve(false)
  }, timeoutMs)
  try {
    return await Promise.race([work.then(() => true), timeout.promise])
  } finally {
    clearTimeout(timer)
  }
}

function kept(reason: string, inspection?: WorktreeInspection): RemoveWorktreeReply {
  return { kind: "kept", reason, inspection }
}
