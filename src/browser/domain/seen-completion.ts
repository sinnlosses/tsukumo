// 利用者が見終わった完了の記録と、その判定。
// 番号は閉じたあとに使い回されるので、終わった時刻も一致したときだけ同じ完了とみなす。

import { z } from "zod"

import type { SessionOverview } from "../../shared/session/session-overview.ts"

/** 番号ごとの、見終わった完了の終わった時刻（エポックミリ秒）。 */
export const seenCompletionsSchema = z.record(z.string(), z.number()).readonly()

export type SeenCompletions = z.infer<typeof seenCompletionsSchema>

type Completion = Pick<SessionOverview, "slot" | "status" | "progress">

/** `shown` は会話の画面に描いている件。変わらなければ同じ参照を返す。 */
export function seenCompletionsAfter(seen: SeenCompletions, shown?: Completion): SeenCompletions {
  if (shown === undefined || isCompletionSeen(seen, shown)) {
    return seen
  }
  const settledAt = settledAtOf(shown)
  return settledAt === undefined ? seen : { ...seen, [shown.slot]: settledAt }
}

export function isCompletionSeen(seen: SeenCompletions, overview: Completion): boolean {
  const settledAt = settledAtOf(overview)
  return settledAt !== undefined && seen[overview.slot] === settledAt
}

function settledAtOf({ status, progress }: Completion): number | undefined {
  return status === "done" &&
    progress.kind === "shown" &&
    progress.elapsed.origin.kind === "settled"
    ? progress.elapsed.origin.settledAt
    : undefined
}
