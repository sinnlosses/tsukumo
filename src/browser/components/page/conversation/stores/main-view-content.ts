// メインビューにいま出している中身（`MainViewContent`）。
//
// 中身は姿1つからは導けない（送った・閉じたの遷移でしか変わらない）。
// そのため `useSession` の姿が変わるたびに、前の中身から次の中身へ進める。

import { create } from "zustand"

import {
  conversationMoment,
  isExchangeClosed,
} from "../../../../../shared/session/conversation-moment.ts"
import type { SessionState } from "../../../../../shared/session/session-state.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"

/**
 * 出している中身。
 * `exchange` はそのやり取りを始めたときの `SessionState.nextTurnId`（依頼で進み、続きのターンでは進まない）。
 * `report` の `arrived` は、このページで働くあいだの中身から入れ替えたか（読み込んだ時点で閉じていたなら false）。
 * `before` は閉じる直前に描いていた姿。あるあいだは、メインビューがその姿のまま消えている途中で、レポートをまだ描いていない。
 */
export type MainViewContent =
  | { readonly kind: "welcome" }
  | { readonly kind: "work"; readonly exchange: number }
  | {
      readonly kind: "report"
      readonly exchange: number
      readonly arrived: boolean
      readonly before?: SessionState
    }

type MainViewContentState = {
  readonly content: MainViewContent
  /** 閉じる直前の姿を手放し、レポートを描かせる。持っていなければ何もしない。 */
  readonly releaseBefore: () => void
}

export const useMainViewContent = create<MainViewContentState>()((set, get) => {
  // `exchange` はほかの件とも重なるので、続けて届く `hello` の姿から決め直させる。
  onSessionSwitch(() => {
    set({ content: { kind: "welcome" } })
  })
  useSession.subscribe((next, previous) => {
    if (next.state === previous.state) {
      return
    }
    const { content } = get()
    const advanced = advanceContent(content, next.state, previous.state)
    if (advanced !== content) {
      set({ content: advanced })
    }
  })
  return {
    content: freshContent(useSession.getState().state),
    releaseBefore: () => {
      const { content } = get()
      if (content.kind === "report" && content.before !== undefined) {
        set({
          content: { kind: "report", exchange: content.exchange, arrived: content.arrived },
        })
      }
    },
  }
})

export function beforeOf(content: MainViewContent): SessionState | undefined {
  return content.kind === "report" ? content.before : undefined
}

function advanceContent(
  content: MainViewContent,
  next: SessionState,
  previous: SessionState,
): MainViewContent {
  if (conversationMoment(next) === "greet") {
    return content.kind === "welcome" ? content : { kind: "welcome" }
  }
  if (content.kind === "welcome" || content.exchange !== next.nextTurnId) {
    return freshContent(next)
  }
  if (content.kind === "work" && isExchangeClosed(next)) {
    return { kind: "report", exchange: content.exchange, arrived: true, before: previous }
  }
  return content
}

/** 閉じる瞬間を見ていない姿から中身を決める。 */
function freshContent(state: SessionState): MainViewContent {
  if (conversationMoment(state) === "greet") {
    return { kind: "welcome" }
  }
  return isExchangeClosed(state)
    ? { kind: "report", exchange: state.nextTurnId, arrived: false }
    : { kind: "work", exchange: state.nextTurnId }
}
