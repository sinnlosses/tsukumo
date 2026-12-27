// 全セッションの概況の購読。
// 最後に流した概況・変わった番号・待ちのタイマーは購読1つごとに持ち、外すと捨てる（見る接続が無い間は概況を組まない）。
//
// 概況には会話の内容（最新のセリフ・問い）が入る。渡す先は `send` だけで、ログにもファイルにも書かない。

import { isDeepEqual } from "remeda"

import {
  type SessionOverview,
  type SessionOverviewChange,
  sessionOverviewOf,
} from "../../../shared/session/session-overview.ts"
import type { SessionRestoration } from "../../../shared/session/session-restoration.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"
import { EVENT_BATCH_INTERVAL_MS } from "./event/event-batch.ts"
import type { SessionManager } from "./session-manager-port.ts"
import type { SessionHolding, SessionRegistry, SessionRegistryEntry } from "./session-registry.ts"

/** 概況の元になるセッション1件。 */
export type OverviewedSession = {
  readonly manager: Pick<SessionManager, "watchState"> & {
    readonly commandSession: { readonly state: () => SessionState }
  }
  readonly workplace: { readonly cwd: string }
}

export type SessionOverviewSubscriptionSource = {
  readonly sessions: Pick<
    SessionRegistry<OverviewedSession>,
    "entries" | "holdings" | "find" | "watch"
  >
  readonly now: () => number
}

/**
 * 全件を同期で1つ `send` へ渡し、以後の変化を流す。外すための関数を返す。
 * 状態の変化は `EVENT_BATCH_INTERVAL_MS` ごとにまとめ、組み直した概況が前と同じなら流さない。
 * 加わり・外れ・戻す件の変化は待たずに流すので、空いた番号を次の件が取っても、外れが先に届く。
 */
export function subscribeSessionOverviews(
  { sessions, now }: SessionOverviewSubscriptionSource,
  send: (change: SessionOverviewChange) => void,
): () => void {
  const sent = new Map<SessionSlot, SessionOverview>()
  const unwatchStates = new Map<SessionSlot, () => void>()
  const changedSlots = new Set<SessionSlot>()
  let timer: ReturnType<typeof setTimeout> | undefined = undefined

  const overviewOf = (slot: SessionSlot, session: OverviewedSession): SessionOverview =>
    sessionOverviewOf(
      { slot, cwd: session.workplace.cwd, state: session.manager.commandSession.state() },
      now(),
    )

  const sendAll = (): void => {
    const overviews = sessions.entries().map(({ slot, entry }) => overviewOf(slot, entry))
    changedSlots.clear()
    for (const overview of overviews) {
      sent.set(overview.slot, overview)
    }
    send({ kind: "all", overviews, restorations: sessions.holdings().flatMap(restorationOf) })
  }

  const sendChanged = (): void => {
    timer = undefined
    const slots = [...changedSlots]
    changedSlots.clear()
    for (const slot of slots) {
      const session = sessions.find(slot)
      if (session === undefined) {
        continue
      }
      const overview = overviewOf(slot, session)
      if (!isDeepEqual(sent.get(slot), overview)) {
        sent.set(slot, overview)
        send({ kind: "changed", overview })
      }
    }
  }

  const watchState = ({ slot, entry }: SessionRegistryEntry<OverviewedSession>): void => {
    unwatchStates.set(
      slot,
      entry.manager.watchState(() => {
        changedSlots.add(slot)
        timer ??= setTimeout(sendChanged, EVENT_BATCH_INTERVAL_MS)
      }),
    )
  }

  const unwatchSessions = sessions.watch((change) => {
    switch (change.kind) {
      case "added":
        watchState(change.added)
        sendAll()
        break
      case "removed":
        unwatchStates.get(change.slot)?.()
        unwatchStates.delete(change.slot)
        changedSlots.delete(change.slot)
        sent.delete(change.slot)
        send(change)
        break
      case "selected":
        send(change)
        break
      case "restorations-changed":
        sendAll()
        break
    }
  })
  sessions.entries().forEach(watchState)
  sendAll()

  return () => {
    unwatchSessions()
    for (const unwatch of unwatchStates.values()) {
      unwatch()
    }
    clearTimeout(timer)
  }
}

function restorationOf(holding: SessionHolding<OverviewedSession>): readonly SessionRestoration[] {
  switch (holding.kind) {
    case "added":
      return []
    case "restoring": {
      const { slot, cwd } = holding.saved
      return [{ slot, cwd, state: { kind: "restoring" } }]
    }
    case "unrestored": {
      const { slot, cwd } = holding.saved
      return [{ slot, cwd, state: { kind: "failed", reason: holding.reason } }]
    }
  }
}
