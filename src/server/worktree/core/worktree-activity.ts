// 作業ツリーのパスごとの進行中の操作の持ち主。加える・作る・消すは、どれもここで占有してから進み、終わったら解放する。

import type { CreationStep, WorktreeCreation } from "../../../shared/worktree/worktree-creation.ts"
import { isInsideWorktree } from "./repository-worktree.ts"

/** 作る作業ツリーの名前と、本体のチェックアウトのパス。 */
type CreationOwner = { readonly name: string; readonly repository: string }

/** `creation-failed` は記録だけで何も占有せず、次の操作が上書きする。 */
type WorktreeActivity =
  | { readonly kind: "opening"; readonly count: number }
  | {
      readonly kind: "creating"
      readonly id: number
      readonly owner: CreationOwner
      readonly step: CreationStep
    }
  | {
      readonly kind: "creation-failed"
      readonly id: number
      readonly owner: CreationOwner
      readonly message: string
    }
  | { readonly kind: "removing" }

/** 作っている作業ツリー1つの占有。`finish` と `fail` のどちらかで解ける。`id` は `WorktreeCreation` の `id`。 */
export type CreationOccupation = {
  readonly id: number
  readonly enter: (step: CreationStep) => void
  readonly finish: () => void
  readonly fail: (message: string) => void
}

/** パスは realpath にそろえてから渡す。 */
export type WorktreeActivities = {
  /** `cwd` にセッションを起こすあいだの占有。同じ `cwd` に重ねられる。返すのは解放の関数で、占有できなければ undefined。 */
  readonly occupyForOpening: (cwd: string) => (() => void) | undefined
  /** `place` に作業ツリーを作るあいだの占有。占有できなければ undefined。 */
  readonly occupyForCreation: (
    place: string,
    owner: CreationOwner,
  ) => CreationOccupation | undefined
  /** 作業ツリー `path` を消すあいだの占有。返すのは解放の関数で、占有できなければ undefined。 */
  readonly occupyForRemoval: (path: string) => (() => void) | undefined
  /** リポジトリの、作っている最中か失敗した作業ツリー。 */
  readonly creationsOf: (repository: string) => readonly WorktreeCreation[]
  readonly dismissCreation: (place: string) => void
}

export function createWorktreeActivities(): WorktreeActivities {
  const activities = new Map<string, WorktreeActivity>()
  let lastCreationId = 0

  /** `path` を含む作業ツリーを、作っているか消しているか。 */
  const isHeld = (path: string): boolean =>
    [...activities].some(
      ([held, { kind }]) =>
        (kind === "creating" || kind === "removing") && isInsideWorktree(held, path),
    )
  /** `path` を丸ごと使えるか。中の作業ツリーや cwd で進んでいる操作も妨げになる。 */
  const isFree = (path: string): boolean =>
    !isHeld(path) &&
    ![...activities].some(
      ([held, { kind }]) => kind !== "creation-failed" && isInsideWorktree(path, held),
    )

  return {
    occupyForOpening: (cwd) => {
      if (isHeld(cwd)) {
        return undefined
      }
      activities.set(cwd, { kind: "opening", count: openingCountOf(activities.get(cwd)) + 1 })
      return () => {
        const count = openingCountOf(activities.get(cwd)) - 1
        if (count > 0) {
          activities.set(cwd, { kind: "opening", count })
        } else {
          activities.delete(cwd)
        }
      }
    },
    occupyForCreation: (place, owner) => {
      if (!isFree(place)) {
        return undefined
      }
      lastCreationId += 1
      const id = lastCreationId
      const enter = (step: CreationStep): void => {
        activities.set(place, { kind: "creating", id, owner, step })
      }
      enter("fetch")
      return {
        id,
        enter,
        finish: () => {
          activities.delete(place)
        },
        fail: (message) => {
          activities.set(place, { kind: "creation-failed", id, owner, message })
        },
      }
    },
    occupyForRemoval: (path) => {
      if (!isFree(path)) {
        return undefined
      }
      activities.set(path, { kind: "removing" })
      return () => {
        activities.delete(path)
      }
    },
    creationsOf: (repository) =>
      [...activities].flatMap(([place, activity]) => {
        const creation = creationOf(activity)
        return creation?.owner.repository === repository
          ? [{ id: creation.id, place, name: creation.owner.name, state: creation.state }]
          : []
      }),
    dismissCreation: (place) => {
      if (activities.get(place)?.kind === "creation-failed") {
        activities.delete(place)
      }
    },
  }
}

function openingCountOf(activity?: WorktreeActivity): number {
  return activity?.kind === "opening" ? activity.count : 0
}

type OwnedCreation = Pick<WorktreeCreation, "id" | "state"> & { readonly owner: CreationOwner }

function creationOf(activity: WorktreeActivity): OwnedCreation | undefined {
  switch (activity.kind) {
    case "creating":
      return {
        id: activity.id,
        owner: activity.owner,
        state: { kind: "creating", step: activity.step },
      }
    case "creation-failed":
      return {
        id: activity.id,
        owner: activity.owner,
        state: { kind: "creation-failed", message: activity.message },
      }
    case "opening":
    case "removing":
      return undefined
  }
}
