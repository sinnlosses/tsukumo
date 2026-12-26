// セッションを加える頼みの cwd を受けるか決め、受けたら加え終わるまで占有する。

import type { CommandRefusalReason } from "../../../shared/command.ts"
import { FRAME_ERROR_REASON } from "../../../shared/frame-error-reason.ts"
import type { WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import type { WorktreeActivities } from "./worktree-activity.ts"

type OpeningOccupation<Workplace> =
  | { readonly kind: "occupied"; readonly workplace: Workplace; readonly release: () => void }
  | { readonly kind: "refused"; readonly reason: CommandRefusalReason }

/** どの関数も投げない。 */
type SessionOpeningPorts<Workplace> = {
  readonly activities: WorktreeActivities
  /** 同じ cwd のセッションが開いているか。 */
  readonly isOpened: (cwd: string) => boolean
  readonly readRepositories: () => Promise<readonly WorktreeRepository[]>
  readonly workplaceAt: (cwd: string) => Workplace
  readonly realPathOf: (cwd: string) => Promise<string>
}

/** 開いているセッションと同じ cwd か、一覧にあるレーンでない作業ツリーだけを受ける。 */
export async function occupySessionPlace<Workplace>(
  cwd: string,
  ports: SessionOpeningPorts<Workplace>,
): Promise<OpeningOccupation<Workplace>> {
  if (!ports.isOpened(cwd) && !isOpenableWorktree(await ports.readRepositories(), cwd)) {
    return { kind: "refused", reason: FRAME_ERROR_REASON.sessionAddCwdUnlisted }
  }
  const release = ports.activities.occupyForOpening(await ports.realPathOf(cwd))
  return release === undefined
    ? { kind: "refused", reason: FRAME_ERROR_REASON.sessionAddWorktreeBusy }
    : { kind: "occupied", workplace: ports.workplaceAt(cwd), release }
}

function isOpenableWorktree(repositories: readonly WorktreeRepository[], cwd: string): boolean {
  return repositories.some(({ worktrees }) =>
    worktrees.some(({ path, lane }) => path === cwd && lane === undefined),
  )
}
