// メインビューが次に移る先（`TurnTravel`）と、見ているやり取りを hash に書く口。
//
// hash の `turn` を書くのはここだけにする。ほかの場所が書くと、`hashchange` で外からの書き換えとみなして、もう一度移る。
// 果たすのは `usePaperPosition` で、移り終えたら `settleTravel` を呼ぶ。

import { create } from "zustand"

import type { SessionState } from "../../../../../shared/session/session-state.ts"
import { readHashRoute, type ViewedTurn, writeHashRoute } from "../../../../stores/location-hash.ts"
import { mainViewTurnsOf } from "../../../../stores/main-view-turn.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"

/** 畳んであるときに開くか（`folded`）と、移った先へフォーカスを移すか（`focus`）。 */
type TravelManner = { readonly folded: "open" | "keep"; readonly focus: "stay" | "turn" }

/** `sent` は、この画面から依頼を送って、そのやり取りが並びに入るのを待つあいだ。 */
export type TurnTravel =
  | { readonly kind: "none" }
  | { readonly kind: "sent" }
  | ({ readonly kind: "turn"; readonly turnId: number } & TravelManner)
  | { readonly kind: "newest" }

type TurnTravelState = {
  readonly travel: TurnTravel
  /** 最後に見た hash の `turn`。これと違う値が `hashchange` で届いたら、外からの書き換え。 */
  readonly knownTurn: ViewedTurn
}

const NO_TRAVEL = { kind: "none" } as const satisfies TurnTravel

export const useTurnTravel = create<TurnTravelState>()((set, get) => {
  onSessionSwitch(() => {
    set({ travel: NO_TRAVEL, knownTurn: "newest" })
  })
  useSession.subscribe((next, previous) => {
    if (next.lastSentAt !== undefined && next.lastSentAt !== previous.lastSentAt) {
      // 答え待ちのあいだの送信は、依頼ではなく答え。
      if (previous.state.pending.length === 0) {
        set({ travel: { kind: "sent" } })
      }
      return
    }
    if (get().travel.kind === "sent" && asideCount(next.state) > asideCount(previous.state)) {
      set({ travel: NO_TRAVEL })
    }
  })
  window.addEventListener("hashchange", () => {
    const { turn } = readHashRoute()
    if (turn !== get().knownTurn) {
      set({ travel: travelFromOutside(turn), knownTurn: turn })
    }
  })
  const { turn } = readHashRoute()
  return {
    travel: turn === "newest" ? NO_TRAVEL : travelFromOutside(turn),
    knownTurn: turn,
  }
})

/** 会話の画面へ移り、そのやり取りの依頼の上端を見せる。 */
export function travelToTurn(turnId: number, manner: TravelManner): void {
  const newestId = mainViewTurnsOf(useSession.getState().state).at(-1)?.id
  const turn = turnId === newestId ? "newest" : turnId
  useTurnTravel.setState({ travel: { kind: "turn", turnId, ...manner }, knownTurn: turn })
  writeHashRoute({ ...readHashRoute(), screen: "conversation", turn })
}

/** 作業中なら末尾、閉じていれば最新の依頼の上端へ移る。 */
export function travelToNewest(): void {
  useTurnTravel.setState({ travel: { kind: "newest" } })
  followNewestTurn()
}

/** 見ているやり取りを最新に戻す。位置は動かさない。 */
export function followNewestTurn(): void {
  const route = readHashRoute()
  if (route.turn !== "newest") {
    useTurnTravel.setState({ knownTurn: "newest" })
    writeHashRoute({ ...route, turn: "newest" })
  }
}

export function settleTravel(): void {
  useTurnTravel.setState({ travel: NO_TRAVEL })
}

function travelFromOutside(turn: ViewedTurn): TurnTravel {
  return turn === "newest"
    ? { kind: "newest" }
    : { kind: "turn", turnId: turn, folded: "open", focus: "stay" }
}

function asideCount({ records }: SessionState): number {
  return records.filter((record) => record.kind === "aside").length
}
