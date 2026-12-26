// 答え待ちのセッションの数と、次に移る先。

import type { SessionOverview } from "../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"

export function awaitingCountOf(overviews: readonly SessionOverview[]): number {
  return overviews.filter(isAwaiting).length
}

/**
 * 並びの順で `shown` の次の答え待ち。最後の次は最初へ戻る。
 * 描いている件が無ければ最初の答え待ち、答え待ちが `shown` だけならその番号、1件も無ければ `none`。
 */
export function nextAwaitingSlot(
  overviews: readonly SessionOverview[],
  shown?: SessionSlot,
): SessionSlot | "none" {
  const start = overviews.findIndex((overview) => overview.slot === shown) + 1
  const next = [...overviews.slice(start), ...overviews.slice(0, start)].find(isAwaiting)
  return next?.slot ?? "none"
}

function isAwaiting(overview: SessionOverview): boolean {
  return overview.status === "awaiting-answer"
}
