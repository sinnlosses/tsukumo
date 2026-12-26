// 検査するまでもなく消せない作業ツリーの判定。一覧の `removable` と、検査・消す頼みの両方が読む。

import type { WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import { isInsideWorktree, owningWorktree } from "./repository-worktree.ts"
import type { LanedWorktree } from "./worktree-lane.ts"

type LanedRepository = Omit<WorktreeRepository, "worktrees"> & {
  readonly worktrees: readonly LanedWorktree[]
}

/** 作業ツリーごとに、消せるかを載せる。 */
export function withRemovable(
  repository: LanedRepository,
  ownCheckout: string,
): WorktreeRepository {
  return {
    ...repository,
    worktrees: repository.worktrees.map((worktree) => ({
      ...worktree,
      removable: removalRefusalOf(repository, worktree, ownCheckout) === undefined,
    })),
  }
}

/** 消せない理由。消せるなら undefined。`ownCheckout` はサーバ自身のチェックアウトの根。パスは realpath にそろえてから渡す。 */
export function removalRefusalOf(
  { path: mainCheckout, worktrees, lanesReadable, creations }: LanedRepository,
  { path, lane }: LanedWorktree,
  ownCheckout: string,
): string | undefined {
  if (path === mainCheckout) {
    return "リポジトリの本体のチェックアウトは消さない"
  }
  if (!lanesReadable) {
    return "tw のレーンを読めず、レーンの作業ツリーか確かめられないので消さない"
  }
  if (lane !== undefined) {
    return `レーンの作業ツリー（${lane.task}）は tw が管理するので消さない`
  }
  if (owningWorktree(worktrees, ownCheckout)?.path === path) {
    return "tsukumo を起こしたチェックアウトは消さない（消すと tsukumo が動かなくなる）"
  }
  if (worktrees.some((other) => other.path !== path && isInsideWorktree(path, other.path))) {
    return "中に別の作業ツリーがあるので消さない"
  }
  if (creations.some(({ place, state }) => place === path && state.kind === "creating")) {
    return "作っている最中の作業ツリーは消さない"
  }
  return undefined
}
