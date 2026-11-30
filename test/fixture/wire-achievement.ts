import { createAchievementCache } from "../../src/server/achievement/adapter/closed-issue.ts"
import type { DiagnosticLog } from "../../src/server/diagnostic/core/diagnostic.ts"
import type { DiagnosticEntry } from "../../src/shared/diagnostic/diagnostic-record.ts"
import { wireAchievement } from "../../src/wiring/achievement.ts"
import { NOOP_CHAT_ARCHIVE } from "./chat.ts"

/** Beads の無い架空のリポジトリへ成果の配線をつなぎ、書かれた足跡を `entries` に集める。 */
export function wireFictionalAchievement(now: () => number = () => 1_000) {
  const entries: DiagnosticEntry[] = []
  const log: DiagnosticLog = {
    append: (added) => {
      entries.push(...added)
    },
    readRange: () => [],
  }
  const cache = createAchievementCache(
    "/fictional",
    () => 1_000,
    () => Promise.resolve({ kind: "missing" }),
  )
  const wired = wireAchievement(
    {
      cwd: "/fictional",
      now,
      inheritedEnv: {},
      driver: { kind: "sdk" },
      chatArchive: NOOP_CHAT_ARCHIVE,
      throwawayQuery: () => undefined,
    },
    cache,
    log,
  )
  return { ...wired, entries }
}
