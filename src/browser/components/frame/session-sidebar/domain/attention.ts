// 利用者の対応が要る3種類の状態と、種類ごとの件数・次に移る先。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { nextSlotWhere } from "../../../../domain/awaiting-session.ts"
import type { SeenCompletions } from "../../../../domain/seen-completion.ts"
import { type RowStanding, rowStandingOf } from "./row-standing.ts"
import type { SessionArrival, SessionKeyTarget } from "./session-key.ts"

/** 並びは画面に出す順。 */
const ATTENTIONS = [
  { standing: "awaiting-answer", arrival: "inquiry" },
  { standing: "failed", arrival: "composer" },
  { standing: "done", arrival: "composer" },
] as const satisfies readonly {
  readonly standing: RowStanding
  readonly arrival: SessionArrival
}[]

export type AttentionStanding = (typeof ATTENTIONS)[number]["standing"]

export type AttentionJump = {
  readonly standing: AttentionStanding
  readonly count: number
  readonly target: SessionKeyTarget
}

export function isAttention(standing: RowStanding): standing is AttentionStanding {
  return ATTENTIONS.some((attention) => attention.standing === standing)
}

/** `overviews` は画面の行の並び。0件の種類は含めない。 */
export function attentionJumpsOf(
  overviews: readonly SessionOverview[],
  seen: SeenCompletions,
  shown?: SessionSlot,
): readonly AttentionJump[] {
  return ATTENTIONS.flatMap(({ standing, arrival }) => {
    const matches = (overview: SessionOverview): boolean =>
      rowStandingOf(overview, seen) === standing
    const slot = nextSlotWhere(overviews, matches, shown)
    return slot === "none"
      ? []
      : [{ standing, count: overviews.filter(matches).length, target: { slot, arrival } }]
  })
}
