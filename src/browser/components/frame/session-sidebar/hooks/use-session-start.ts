// 作業ツリーに新規のセッションを始める口と、加わった件を選ぶまでの待ち。
// サイドバーは並びに無い番号を選べないので、頼んだ件が概況に現れてから選ぶ。

import { useState } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import type { WorktreeCreation } from "../../../../../shared/worktree/worktree-creation.ts"
import type { WorktreeList } from "../../../../../shared/worktree/worktree-list.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { useSession } from "../../../../stores/session.ts"
import type { SessionSelection } from "./use-session-selection.ts"

type Starting =
  | { readonly kind: "idle" }
  | { readonly kind: "sending"; readonly path: string }
  | { readonly kind: "refused"; readonly path: string; readonly notice: string }

/** 選ぶのを待っている件。作業ツリーを作る頼みでは番号がまだ無いので、置き場で待つ。 */
type Awaited =
  | { readonly kind: "none" }
  | { readonly kind: "slot"; readonly slot: SessionSlot }
  | { readonly kind: "creation"; readonly id: number; readonly place: string }

export type SessionStart = {
  readonly starting: Starting
  /** 行から始める。断られたら `starting` に理由を残す。 */
  readonly start: (path: string) => void
  /** 始めて、断られた理由を返す。受けられたら空。 */
  readonly startWithReply: (path: string) => Promise<string>
  /** 作っている作業ツリーに現れる件を待って選ぶ。その作成に失敗したら待つのをやめる。 */
  readonly awaitCreation: (creation: Pick<WorktreeCreation, "id" | "place">) => void
}

export function useSessionStart(
  overviews: readonly SessionOverview[],
  select: SessionSelection,
  list?: WorktreeList,
): SessionStart {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [starting, setStarting] = useState<Starting>({ kind: "idle" })
  const [awaited, setAwaited] = useState<Awaited>({ kind: "none" })
  const arrived = arrivedSlotOf(awaited, overviews)
  const failed = awaited.kind === "creation" && list !== undefined && hasFailed(list, awaited.id)

  useExternalSync(() => {
    if (arrived !== undefined) {
      setAwaited({ kind: "none" })
      select({ slot: arrived, arrival: "composer" })
    } else if (failed) {
      setAwaited({ kind: "none" })
    }
  }, [arrived, failed, select])

  const startWithReply = async (path: string): Promise<string> => {
    const result = await dispatchAwaited((client) => client.sessionRegistry.add({ cwd: path }))
    if (result.kind === "ok") {
      setAwaited({ kind: "slot", slot: result.value })
      return ""
    }
    return result.kind === "invalid" ? result.reason : "サーバに届かなかった"
  }

  const start = async (path: string): Promise<void> => {
    setStarting({ kind: "sending", path })
    const notice = await startWithReply(path)
    setStarting(notice === "" ? { kind: "idle" } : { kind: "refused", path, notice })
  }

  return {
    starting,
    start: (path) => {
      void start(path)
    },
    startWithReply,
    awaitCreation: ({ id, place }) => {
      setAwaited({ kind: "creation", id, place })
    },
  }
}

function arrivedSlotOf(
  awaited: Awaited,
  overviews: readonly SessionOverview[],
): SessionSlot | undefined {
  switch (awaited.kind) {
    case "none":
      return undefined
    case "slot":
      return overviews.find(({ slot }) => slot === awaited.slot)?.slot
    case "creation":
      return overviews.find(({ cwd }) => cwd === awaited.place)?.slot
  }
}

function hasFailed(list: WorktreeList, creationId: number): boolean {
  return list.repositories.some(({ creations }) =>
    creations.some(({ id, state }) => id === creationId && state.kind === "creation-failed"),
  )
}
