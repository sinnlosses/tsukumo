// サーバを終える前と起こし直す前に数える、途切れるセッションと受付の依頼の件数と、それを伝える文。

import type { RoomStatus } from "./conversation-moment.ts"

export type SessionCensus = {
  readonly working: number
  readonly awaiting: number
  /** 処理中の受付の依頼。 */
  readonly intake: number
}

export function sessionCensusOf(statuses: readonly RoomStatus[], intake: number): SessionCensus {
  return {
    working: statuses.filter((status) => status === "working").length,
    awaiting: statuses.filter((status) => status === "awaiting-answer").length,
    intake,
  }
}

/** 途切れるものが無ければ空。 */
export function interruptionAlertOf(
  { working, awaiting, intake }: SessionCensus,
  operation: "止める" | "起こし直す",
): string {
  const counts = [
    ...(working === 0 ? [] : [`作業中 ${String(working)} 件`]),
    ...(awaiting === 0 ? [] : [`答え待ち ${String(awaiting)} 件`]),
  ]
  const ending = `${operation}と、どれも途中で終わる。`
  if (counts.length === 0) {
    return intake === 0 ? "" : `処理中の受付の依頼が ${String(intake)} 件ある。${ending}`
  }
  const sessions = `${counts.join("・")}のセッション`
  return intake === 0
    ? `${sessions}がある。${ending}`
    : `${sessions}と、処理中の受付の依頼 ${String(intake)} 件がある。${ending}`
}
