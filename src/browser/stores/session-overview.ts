// 全セッションの概況と、会話の画面に描いているセッションを持つ store。
// 書き込むのは接続（`useSessionConnection`）だけで、切れているあいだは最後の値を残す。
// 描いている番号と見終わった完了の記録は `sessionStorage` にも残し、同じタブを開き直したときに引き継ぐ。

import { z } from "zod"
import { create } from "zustand"

import type { SessionOverview } from "../../shared/session/session-overview.ts"
import { isRestoring, type SessionRestoration } from "../../shared/session/session-restoration.ts"
import { type SessionSlot, sessionSlotSchema } from "../../shared/session/session-slot.ts"
import { namedSlotOf } from "../domain/named-slot-url.ts"
import {
  type SeenCompletions,
  seenCompletionsAfter,
  seenCompletionsSchema,
} from "../domain/seen-completion.ts"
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
  /** 保存から戻す途中か、戻せなかった件。レジストリの並びの順。 */
  readonly restorations: readonly SessionRestoration[]
  readonly shown: ShownSession
  /** 描いている件が替わった回数。画面の作り直しの `key` にする。 */
  readonly switchCount: number
  readonly seenCompletions: SeenCompletions
  readonly putRestorations: (restorations: readonly SessionRestoration[]) => void
  /** 描いている件が無くなっても、戻す途中なら最後の画面を残す。同じ変化の `putRestorations` を先に呼ぶ。 */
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

const seenCompletionsPreference = sessionPreference<SeenCompletions>(
  "tsukumo-seen-completion",
  seenCompletionsSchema,
  {},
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

export const useSessionOverview = create<SessionOverviewStoreState>()((set, get) => {
  /** 概況か描いている件を替える。見終わった記録は同じ `set` で書き、記録の遅れた1拍を描かせない。 */
  const put = (
    change: Partial<Pick<SessionOverviewStoreState, "overviews" | "shown" | "switchCount">>,
  ): void => {
    const { overviews, shown, seenCompletions: before } = { ...get(), ...change }
    const shownSlot = shownSlotOf(shown)
    const seenCompletions = seenCompletionsAfter(
      before,
      overviews?.find(({ slot }) => slot === shownSlot),
    )
    if (seenCompletions !== before) {
      seenCompletionsPreference.save(seenCompletions)
    }
    set({ ...change, seenCompletions })
  }
  return {
    restorations: [],
    shown: { kind: "none" },
    switchCount: 0,
    seenCompletions: seenCompletionsPreference.load(),
    putRestorations: (restorations) => {
      set({ restorations })
    },
    putOverviews: (overviews) => {
      const { shown, restorations } = get()
      const closed =
        shown.kind === "drawn" &&
        !overviews.some((overview) => overview.slot === shown.slot) &&
        !isRestoring(restorations, shown.slot)
      put({ overviews, ...(closed && { shown: { kind: "gone", slot: shown.slot } }) })
    },
    showSlot: (slot) => {
      const { shown, switchCount } = get()
      if (shown.kind === "drawn" && shown.slot === slot) {
        return
      }
      shownSlotPreference.save(slot)
      if (shown.kind === "none") {
        put({ shown: { kind: "drawn", slot } })
        return
      }
      put({ shown: { kind: "drawn", slot }, switchCount: switchCount + 1 })
      writeHashRoute({
        screen: "conversation",
        turn: "newest",
        pack: { kind: "in-use" },
        achievementDate: { kind: "today" },
        reportArchive: { kind: "unspecified" },
      })
      void queryClient.resetQueries({ predicate: (query) => !isServerWideQuery(query) })
    },
  }
})

/** 描いている件が替わるたびに呼ぶ。やり取りの番号やタスクの鍵はセッションごとに振るので、それを覚える store が前の件の値を捨てるのに使う。 */
export function onSessionSwitch(forget: () => void): void {
  useSessionOverview.subscribe((next, previous) => {
    if (next.switchCount !== previous.switchCount) {
      forget()
    }
  })
}

/** 並ぶ件も、これから並ぶ戻す途中の件も無いか。概況が届くまでは false。 */
export function isSessionless({
  overviews,
  restorations,
}: Pick<SessionOverviewStoreState, "overviews" | "restorations">): boolean {
  return overviews?.length === 0 && !restorations.some(({ state }) => state.kind === "restoring")
}

/** 描いている件の番号。描いていない・閉じたあとは無い。 */
export function shownSlotOf(shown: ShownSession): SessionSlot | undefined {
  return shown.kind === "drawn" ? shown.slot : undefined
}
