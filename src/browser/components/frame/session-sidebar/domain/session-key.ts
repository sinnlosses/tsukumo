// セッションを移るキー（⌃⌥ と数字・⌃⌥A）の読み取りと行き先。
// ⌃ だけと数字は cmux がペインの中のタブの切り替えに使うので、⌥ を足した押し方にする。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { nextAwaitingSlot } from "../../../../domain/awaiting-session.ts"

export type SessionKeyEvent = {
  readonly code: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly isComposing: boolean
}

/** 選んだ件を描いたあとにフォーカスを置く場所。`inquiry` はお伺いのカード。 */
export type SessionArrival = "composer" | "inquiry"

export type SessionKeyTarget = { readonly slot: SessionSlot; readonly arrival: SessionArrival }

/**
 * ⌃⌥ と数字はその番号の件、⌃⌥A は `overviews` の並びで `shown` の次の答え待ち。
 * ほかのキー・IME の変換中・行き先が無いときは `none`。
 * Option を伴うと `key` は記号（⌥1 は `¡`）になるので、配列に依らない `code` で読む。
 */
export function sessionKeyTargetOf(
  event: SessionKeyEvent,
  overviews: readonly SessionOverview[],
  shown?: SessionSlot,
): SessionKeyTarget | "none" {
  if (event.isComposing || !event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) {
    return "none"
  }
  if (event.code === "KeyA") {
    const slot = nextAwaitingSlot(overviews, shown)
    return slot === "none" ? "none" : { slot, arrival: "inquiry" }
  }
  const digit = /^(?:Digit|Numpad)(\d)$/u.exec(event.code)?.[1]
  const numbered = overviews.find(({ slot }) => String(slot) === digit)
  return numbered === undefined ? "none" : { slot: numbered.slot, arrival: "composer" }
}
