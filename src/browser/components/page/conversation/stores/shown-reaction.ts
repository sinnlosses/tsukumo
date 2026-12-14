// 吹き出しに出す反応（`shownReaction`）を、中身が同じなら同じ参照で返す場所。
//
// 導出は姿・先頭の札・いまの時刻から毎回やり直すが、結果の中身が直前と等しければ直前のものを返す。
// 姿の参照がイベントごとに替わっても、反応が変わらなければ購読している部品を描き直さない。
//
// 直前の結果は呼ぶ部品ごとに持つ。
// 部品ごとに時計（`now`）が違い、待ちの一言の期日をまたぐ間は結果も違うので、
// 1つを共有すると互いの結果で書き換え合い、useSyncExternalStore の整合の確認が毎回「変わった」と判定して描き直しが止まらなくなる。

import { replaceEqualDeep } from "@tanstack/react-query"
import { useRef } from "react"

import type { WelcomeHead } from "../../../../../shared/recommendation/welcome-greeting.ts"
import {
  shownReaction,
  type ShownReaction,
  waitingLineDueAt,
} from "../../../../../shared/session/shown-reaction.ts"
import { useSession } from "../../../../stores/session.ts"
import { dayAwareClockTime } from "../../../../utils/clock.ts"

const NO_REACTION: ShownReaction = { kind: "none" }

/** 待ちの一言を出し始める時刻（`waitingLineDueAt`）。数なので、姿が替わっても同じなら描き直さない。 */
export function useWaitingLineDueAt(): number | undefined {
  return useSession((session) => waitingLineDueAt(session.state))
}

export function useShownReaction(head: WelcomeHead, now: number): ShownReaction {
  const previous = useRef(NO_REACTION)
  return useSession((session) => {
    previous.current = replaceEqualDeep(
      previous.current,
      shownReaction(session.state, head, now, dayAwareClockTime),
    )
    return previous.current
  })
}
