// 全セッションの概況と、会話の画面に描いているセッションの番号を持つ store。
// 書き込むのは接続（`useSessionConnection`）だけで、切れているあいだは最後の値を残す。

import { create } from "zustand"

import type { SessionOverview } from "../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"
import { queryClient } from "../lib/query-client.ts"

type SessionOverviewStoreState = {
  /** レジストリの並びの順。 */
  readonly overviews: readonly SessionOverview[]
  /** 最後に `hello` を描いた件。最初の `hello` までは無い。 */
  readonly shownSlot?: SessionSlot
  readonly putOverviews: (overviews: readonly SessionOverview[]) => void
  /** 描く件を替える。別の件に替わったら、`/rpc` の答えを新しい件から取り直す。 */
  readonly showSlot: (slot: SessionSlot) => void
}

export const useSessionOverview = create<SessionOverviewStoreState>()((set, get) => ({
  overviews: [],
  putOverviews: (overviews) => {
    set({ overviews })
  },
  showSlot: (slot) => {
    const { shownSlot } = get()
    if (shownSlot === slot) {
      return
    }
    set({ shownSlot: slot })
    if (shownSlot !== undefined) {
      void queryClient.resetQueries()
    }
  },
}))
