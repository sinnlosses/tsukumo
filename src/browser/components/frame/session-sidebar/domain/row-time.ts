// サイドバーの行の1段目に出す時間。概況から起点を選び、今の時刻から字を組む。

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { ROW_STANDINGS, type RowStanding } from "./row-standing.ts"

/** `elapsed` は `since` からの経過、`ago` は `since` から経った時間に「前」を付ける。 */
export type RowTime =
  | { readonly kind: "none" }
  | { readonly kind: "elapsed" | "ago"; readonly since: number }

const NO_TIME = { kind: "none" } as const satisfies RowTime

const MINUTE_SECONDS = 60
const HOUR_SECONDS = 3600

export function rowTimeOf(
  { progress, inquiries }: Pick<SessionOverview, "progress" | "inquiries">,
  standing: RowStanding,
): RowTime {
  if (progress.kind === "none") {
    return NO_TIME
  }
  const { origin } = progress.elapsed
  switch (ROW_STANDINGS[standing].time) {
    case "elapsed":
      return origin.kind === "idle" ? NO_TIME : { kind: "elapsed", since: origin.startedAt }
    case "waited":
      return inquiries.length === 0
        ? NO_TIME
        : { kind: "elapsed", since: Math.min(...inquiries.map(({ askedAt }) => askedAt)) }
    case "settled":
      return origin.kind === "settled" ? { kind: "ago", since: origin.settledAt } : NO_TIME
    case "none":
      return NO_TIME
  }
}

/** 出さない時間は空。1分を過ぎたら秒を、「前」では1時間を過ぎたら分も省く。 */
export function rowTimeText(time: RowTime, now: number): string {
  if (time.kind === "none") {
    return ""
  }
  const seconds = Math.max(0, Math.floor((now - time.since) / 1000))
  const suffix = time.kind === "ago" ? "前" : ""
  if (seconds < MINUTE_SECONDS) {
    return `${String(seconds)}秒${suffix}`
  }
  if (seconds < HOUR_SECONDS) {
    return `${String(Math.floor(seconds / MINUTE_SECONDS))}分${suffix}`
  }
  const hours = String(Math.floor(seconds / HOUR_SECONDS))
  const minutes = String(Math.floor((seconds % HOUR_SECONDS) / MINUTE_SECONDS)).padStart(2, "0")
  return time.kind === "ago" ? `${hours}時間前` : `${hours}時間${minutes}分`
}
