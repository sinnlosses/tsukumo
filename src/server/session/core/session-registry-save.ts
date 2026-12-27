// セッションレジストリを保存の行に組み、変わるたびに書き出すところ。

import { isDeepEqual } from "remeda"

import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"
import type { SavedSession } from "./saved-session.ts"
import type { SessionManager } from "./session-manager-port.ts"
import type { SessionHolding, SessionRegistry, SessionRegistryEntry } from "./session-registry.ts"

/** 保存の行の元になるセッション1件。 */
export type SaveableSession = {
  readonly manager: Pick<SessionManager, "watchState"> & {
    readonly commandSession: { readonly state: () => SessionState }
  }
  readonly workplace: { readonly cwd: string }
}

/**
 * いまの行を `write` へ渡し、以後は行が変わるたびに全体を渡す。
 * 変化は同じ tick の終わりにまとめる。起こし直しは姿を初期値へ戻してから流し直すので、知らせごとに組むとパックの欠けた行が出る。
 * 返す関数は、待っている変化を渡してから止める。もう一度呼ぶと、いまの行から始め直す。
 */
export function keepSessionRegistrySaved(options: {
  readonly sessions: Pick<SessionRegistry<SaveableSession>, "entries" | "holdings" | "watch">
  readonly write: (rows: readonly SavedSession[]) => void
}): () => void {
  const { sessions, write } = options
  const unwatchStates = new Map<SessionSlot, () => void>()
  let written: readonly SavedSession[] | undefined = undefined
  let scheduled = false

  const save = (): void => {
    scheduled = false
    const rows = sessions.holdings().map(savedSessionOf)
    if (!isDeepEqual(written, rows)) {
      written = rows
      write(rows)
    }
  }
  const saveAtTickEnd = (): void => {
    if (scheduled) {
      return
    }
    scheduled = true
    queueMicrotask(() => {
      if (scheduled) {
        save()
      }
    })
  }
  const watchState = ({ slot, entry }: SessionRegistryEntry<SaveableSession>): void => {
    unwatchStates.set(slot, entry.manager.watchState(saveAtTickEnd))
  }
  const unwatchSessions = sessions.watch((change) => {
    switch (change.kind) {
      case "added":
        watchState(change.added)
        saveAtTickEnd()
        break
      case "removed":
        unwatchStates.get(change.slot)?.()
        unwatchStates.delete(change.slot)
        saveAtTickEnd()
        break
      case "restorations-changed":
        saveAtTickEnd()
        break
      case "selected":
        break
    }
  })
  sessions.entries().forEach(watchState)
  save()

  return () => {
    unwatchSessions()
    for (const unwatch of unwatchStates.values()) {
      unwatch()
    }
    unwatchStates.clear()
    if (scheduled) {
      save()
    }
  }
}

function savedSessionOf(holding: SessionHolding<SaveableSession>): SavedSession {
  if (holding.kind !== "added") {
    return holding.saved
  }
  const { slot, entry } = holding
  const { character, chatMode, session } = entry.manager.commandSession.state()
  return {
    slot,
    cwd: entry.workplace.cwd,
    ...(character === undefined ? {} : { pack: character.pack }),
    chat: chatMode,
    ...(session.kind === "starting" ? {} : { sessionId: session.sessionId }),
  }
}
