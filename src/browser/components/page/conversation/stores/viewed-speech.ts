// 立ち絵がいま従っているセリフ（`ViewedSpeech`）。
// 流れの行・声の器の行・立ち絵が同じ状態を読むので、ページで1つ持つ。
//
// 解く書き口はここだけ（部品の effect では解かない）。読み込み時に1回だけ張る購読は次の4つ。
// - `useSession`: 姿が変わるたびに失効の規則（`expiredViewedSpeech`）に掛け、姿の世代が替わったときも解く
// - `useTurnTravel`: やり取りへ移ったら解く
// - `useInquiryJump`: お伺いまで送ったら解く
// - `useFoldedTurns`・`useOpenedTurns`: 留めた行のやり取りが畳まれたら解く

import { create } from "zustand"

import { turnSpeeches } from "../../../../../shared/session/turn-speech.ts"
import { useInquiryJump } from "../../../../stores/inquiry-jump.ts"
import { mainViewTurnsOf } from "../../../../stores/main-view-turn.ts"
import { useSession } from "../../../../stores/session.ts"
import {
  expiredViewedSpeech,
  LATEST_VIEWED_SPEECH,
  pinAnchorOf,
  toggledViewedSpeech,
  type ViewedSpeech,
} from "../domain/pinned-speech.ts"
import { foldedTurnIdsOf, useFoldedTurns } from "./folded-turn.ts"
import { openedTurnIdsOf, useOpenedTurns } from "./opened-turn.ts"
import { useTurnTravel } from "./turn-travel.ts"

type ViewedSpeechState = {
  readonly viewed: ViewedSpeech
  /** 行を押す（留める・同じ行をもう一度で最新へ戻す）。 */
  readonly toggle: (turnId: number, index: number) => void
  /** 留めを解いて最新へ戻す。 */
  readonly release: () => void
}

export const useViewedSpeech = create<ViewedSpeechState>()((set, get) => {
  const release = (): void => {
    if (get().viewed.kind === "pinned") {
      set({ viewed: LATEST_VIEWED_SPEECH })
    }
  }
  const settle = (): void => {
    const { viewed } = get()
    const expired = expiredViewedSpeech(viewed, turnSpeeches(useSession.getState().state.records))
    if (expired !== viewed) {
      set({ viewed: expired })
    }
  }
  const releaseIfFolded = (
    before: Parameters<typeof foldedInPage>,
    after: Parameters<typeof foldedInPage>,
  ): void => {
    const { viewed } = get()
    if (
      viewed.kind === "pinned" &&
      !foldedInPage(...before).has(viewed.turnId) &&
      foldedInPage(...after).has(viewed.turnId)
    ) {
      release()
    }
  }
  useSession.subscribe((next, previous) => {
    if (next.generation !== previous.generation) {
      release()
      return
    }
    if (next.state !== previous.state) {
      settle()
    }
  })
  useTurnTravel.subscribe((next, previous) => {
    const { kind } = next.travel
    if (next.travel !== previous.travel && (kind === "turn" || kind === "newest")) {
      release()
    }
  })
  useInquiryJump.subscribe((next, previous) => {
    if (next.jump.signal > previous.jump.signal) {
      release()
    }
  })
  useFoldedTurns.subscribe((next, previous) => {
    const opened = useOpenedTurns.getState()
    releaseIfFolded([previous, opened], [next, opened])
  })
  useOpenedTurns.subscribe((next, previous) => {
    const folded = useFoldedTurns.getState()
    releaseIfFolded([folded, previous], [folded, next])
  })
  return {
    viewed: LATEST_VIEWED_SPEECH,
    toggle: (turnId, index) => {
      const turns = turnSpeeches(useSession.getState().state.records)
      set({ viewed: toggledViewedSpeech(get().viewed, turnId, index, pinAnchorOf(turns)) })
    },
    release,
  }
})

/** 畳んで出しているやり取りの番号。畳み終えたもののうち、手で開いていないもの。 */
function foldedInPage(
  folded: Parameters<typeof foldedTurnIdsOf>[0],
  opened: Parameters<typeof openedTurnIdsOf>[0],
): ReadonlySet<number> {
  const { state, generation } = useSession.getState()
  const openedIds = openedTurnIdsOf(opened, generation)
  const turnIds = mainViewTurnsOf(state).map((turn) => turn.id)
  return new Set(
    [...foldedTurnIdsOf(folded, generation, turnIds)].filter((id) => !openedIds.has(id)),
  )
}
