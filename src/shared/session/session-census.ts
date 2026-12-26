// サーバを終える前に数える、終えると途切れるセッションの件数と、それを伝える文。

import type { RoomStatus } from "./conversation-moment.ts"

export type SessionCensus = { readonly working: number; readonly awaiting: number }

export function sessionCensusOf(statuses: readonly RoomStatus[]): SessionCensus {
  return {
    working: statuses.filter((status) => status === "working").length,
    awaiting: statuses.filter((status) => status === "awaiting-answer").length,
  }
}

/** 途切れるセッションが無ければ空。 */
export function interruptionAlertOf({ working, awaiting }: SessionCensus): string {
  const counts = [
    ...(working === 0 ? [] : [`作業中 ${String(working)} 件`]),
    ...(awaiting === 0 ? [] : [`答え待ち ${String(awaiting)} 件`]),
  ]
  return counts.length === 0
    ? ""
    : `${counts.join("・")}のセッションがある。止めると、どれも途中で終わる。`
}
