// セッションを移るキー（⌃⌥ と数字・⌃⌥A）の行き先。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { nextAwaitingSlot } from "../../../../domain/awaiting-session.ts"
import { gridKeyMessage, type GridKeyEvent } from "../../../../lib/grid-key.ts"

/** 選んだ件を描いたあとにフォーカスを置く場所。`inquiry` はお伺いのカード。 */
export type SessionArrival = "composer" | "inquiry"

export type SessionKeyTarget = { readonly slot: SessionSlot; readonly arrival: SessionArrival }

/** ⌃⌥ と数字はその番号の件、⌃⌥A は `overviews` の並びで `shown` の次の答え待ち。ほかのキーと、行き先が無いときは `none`。 */
export function sessionKeyTargetOf(
  event: GridKeyEvent,
  overviews: readonly SessionOverview[],
  shown?: SessionSlot,
): SessionKeyTarget | "none" {
  const message = gridKeyMessage(event)
  if (message === "none") {
    return "none"
  }
  if ("command" in message) {
    const slot = nextAwaitingSlot(overviews, shown)
    return slot === "none" ? "none" : { slot, arrival: "inquiry" }
  }
  const numbered = overviews.find(({ slot }) => slot === message.digit)
  return numbered === undefined ? "none" : { slot: numbered.slot, arrival: "composer" }
}
