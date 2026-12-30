// 答え待ちのセッションの数と、答え待ちや条件に合うセッションのうち次に移る先。

import type { SessionOverview } from "../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"

export function awaitingCountOf(overviews: readonly SessionOverview[]): number {
  return overviews.filter(isAwaiting).length
}

/**
 * 並びの順で `shown` の次の該当。最後の次は最初へ戻る。
 * 描いている件が無ければ最初の該当、該当が `shown` だけならその番号、1件も無ければ `none`。
 */
export function nextSlotWhere(
  overviews: readonly SessionOverview[],
  matches: (overview: SessionOverview) => boolean,
  shown?: SessionSlot,
): SessionSlot | "none" {
  const start = overviews.findIndex((overview) => overview.slot === shown) + 1
  const next = [...overviews.slice(start), ...overviews.slice(0, start)].find(matches)
  return next?.slot ?? "none"
}

export function nextAwaitingSlot(
  overviews: readonly SessionOverview[],
  shown?: SessionSlot,
): SessionSlot | "none" {
  return nextSlotWhere(overviews, isAwaiting, shown)
}

function isAwaiting(overview: SessionOverview): boolean {
  return overview.status === "awaiting-answer"
}
