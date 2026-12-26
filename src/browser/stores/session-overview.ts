// 全セッションの概況と、会話の画面に描いているセッションを持つ store。
// 書き込むのは接続（`useSessionConnection`）だけで、切れているあいだは最後の値を残す。
// 描いている番号は `sessionStorage` にも残し、同じタブを開き直したときに同じ件を選ぶ。

import { z } from "zod"
import { create } from "zustand"

import type { SessionOverview } from "../../shared/session/session-overview.ts"
import { type SessionSlot, sessionSlotSchema } from "../../shared/session/session-slot.ts"
import { namedSlotOf } from "../domain/named-slot-url.ts"
import { isServerWideQuery, queryClient } from "../lib/query-client.ts"
import { sessionPreference } from "../utils/local-preference.ts"
import { writeHashRoute } from "./location-hash.ts"

/** 会話の画面に描いている件。`none` は最初の `hello` まで、`gone` は描いていた件が閉じてから次の `hello` まで。 */
export type ShownSession =
  | { readonly kind: "none" }
  | { readonly kind: "drawn"; readonly slot: SessionSlot }
  | { readonly kind: "gone"; readonly slot: SessionSlot }

type SessionOverviewStoreState = {
  /** レジストリの並びの順。届くまでは無く、0件なら空の配列。 */
  readonly overviews?: readonly SessionOverview[]
  readonly shown: ShownSession
  /** 描いている件が替わった回数。画面の作り直しの `key` にする。 */
  readonly switchCount: number
  readonly putOverviews: (overviews: readonly SessionOverview[]) => void
  /**
   * 描く件を替える。別の件に替わったら、出している画面を会話の画面へ戻し、`/rpc` の答えのうちセッションごとのものを新しい件から取り直す。
   * 閉じた番号は次に加えた件が使い回すので、`gone` からは同じ番号でも替わったことにする。
   */
  readonly showSlot: (slot: SessionSlot) => void
}

const shownSlotPreference = sessionPreference<SessionSlot | undefined>(
  "tsukumo-session-slot",
  z.union([sessionSlotSchema, z.undefined()]),
  undefined,
)

/**
 * 開いたページが最初に選ぶ件。URL が名指した件か、無ければ同じタブで最後に描いていた件。
 * 名指しは `sessionStorage` へ移して URL から外す（残すと、あとから選んだ件が読み込み直しで戻る）。
 */
export function takeInitialSlot(): SessionSlot | undefined {
  const named = namedSlotOf(window.location.href)
  if (named === undefined) {
    return shownSlotPreference.load()
  }
  shownSlotPreference.save(named.slot)
  window.history.replaceState(window.history.state, "", named.restUrl)
  return named.slot
}

export const useSessionOverview = create<SessionOverviewStoreState>()((set, get) => ({
  shown: { kind: "none" },
  switchCount: 0,
  putOverviews: (overviews) => {
    const { shown } = get()
    const closed =
      shown.kind === "drawn" && !overviews.some((overview) => overview.slot === shown.slot)
    set({ overviews, ...(closed && { shown: { kind: "gone", slot: shown.slot } }) })
  },
  showSlot: (slot) => {
    const { shown, switchCount } = get()
    if (shown.kind === "drawn" && shown.slot === slot) {
      return
    }
    shownSlotPreference.save(slot)
    if (shown.kind === "none") {
      set({ shown: { kind: "drawn", slot } })
      return
    }
    set({ shown: { kind: "drawn", slot }, switchCount: switchCount + 1 })
    writeHashRoute({
      screen: "conversation",
      turn: "newest",
      pack: { kind: "in-use" },
      achievementDate: { kind: "today" },
      reportArchive: { kind: "unspecified" },
    })
    void queryClient.resetQueries({ predicate: (query) => !isServerWideQuery(query) })
  },
}))

/** 描いている件が替わるたびに呼ぶ。やり取りの番号やタスクの鍵はセッションごとに振るので、それを覚える store が前の件の値を捨てるのに使う。 */
export function onSessionSwitch(forget: () => void): void {
  useSessionOverview.subscribe((next, previous) => {
    if (next.switchCount !== previous.switchCount) {
      forget()
    }
  })
}

/** 描いている件の番号。描いていない・閉じたあとは無い。 */
export function shownSlotOf(shown: ShownSession): SessionSlot | undefined {
  return shown.kind === "drawn" ? shown.slot : undefined
}
