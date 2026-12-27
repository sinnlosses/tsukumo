// 常駐のサーバが持つ claude の子の予算。
// 起きている子の数が上限を超えるか、物理メモリの空きが下限を割ったら、手すきの時間が長いセッションから休止する。

import { sortBy, take } from "remeda"

import type { SessionManager } from "./session-manager-port.ts"

/** 物理メモリの総量と、解放できる分も含む空きの割合（0〜100）。 */
export type MemoryReading =
  | { readonly kind: "read"; readonly totalBytes: number; readonly availablePercent: number }
  | { readonly kind: "unread" }

export type BudgetedSession = Pick<SessionManager, "hibernationStanding" | "hibernate">

const CHECK_INTERVAL_MS = 60_000
/** claude の子1つと、その下の利用者のグローバルの MCP サーバのぶん。 */
const BYTES_PER_CLAUDE = 256 * 1024 ** 2
const CLAUDE_SHARE_OF_MEMORY = 1 / 8
const AVAILABLE_FLOOR_PERCENT = 15

/** `sysctl -n hw.memsize kern.memorystatus_level` の出力（1行に1つの値）を読む。 */
export function parseMemoryReading(output: string): MemoryReading {
  const [totalBytes, availablePercent] =
    /^(\d+)\n(\d+)$/.exec(output.trim())?.slice(1).map(Number) ?? []
  return totalBytes !== undefined &&
    availablePercent !== undefined &&
    totalBytes > 0 &&
    availablePercent <= 100
    ? { kind: "read", totalBytes, availablePercent }
    : { kind: "unread" }
}

export function watchSessionBudget(ports: {
  readonly sessions: () => readonly BudgetedSession[]
  readonly readMemory: () => Promise<MemoryReading>
}): void {
  const timer = setTimeout(() => {
    void (async () => {
      const memory = await ports.readMemory()
      if (memory.kind === "read") {
        for (const session of overBudgetSessions(ports.sessions(), memory)) {
          session.hibernate()
        }
      }
      watchSessionBudget(ports)
    })()
  }, CHECK_INTERVAL_MS)
  timer.unref()
}

function overBudgetSessions(
  sessions: readonly BudgetedSession[],
  memory: Extract<MemoryReading, { kind: "read" }>,
): readonly BudgetedSession[] {
  const standings = sessions.map((session) => ({
    session,
    standing: session.hibernationStanding(),
  }))
  const runningCount = standings.filter(({ standing }) => standing.kind !== "absent").length
  const idle = standings.flatMap(({ session, standing }) =>
    standing.kind === "idle" ? [{ session, since: standing.since }] : [],
  )
  return take(
    sortBy(idle, ({ since }) => since),
    Math.max(runningCount - runningLimitOf(memory.totalBytes), shortageOf(memory)),
  ).map(({ session }) => session)
}

function runningLimitOf(totalBytes: number): number {
  return Math.max(1, Math.floor((totalBytes * CLAUDE_SHARE_OF_MEMORY) / BYTES_PER_CLAUDE))
}

/** 割合を先に小数へ直すと、誤差で切り上げが1つ増えることがある。 */
function shortageOf({
  totalBytes,
  availablePercent,
}: Extract<MemoryReading, { kind: "read" }>): number {
  const missingPercent = Math.max(0, AVAILABLE_FLOOR_PERCENT - availablePercent)
  return Math.ceil((totalBytes * missingPercent) / (100 * BYTES_PER_CLAUDE))
}
