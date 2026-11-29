import { describe, expect, it, vi } from "vitest"

import { createAchievementCache } from "../../src/server/achievement/adapter/closed-issue.ts"
import type { DiagnosticLog } from "../../src/server/diagnostic/core/diagnostic.ts"
import type { DiagnosticEntry } from "../../src/shared/diagnostic/diagnostic-record.ts"
import { wireAchievement } from "../../src/wiring/achievement.ts"
import { NOOP_CHAT_ARCHIVE } from "../fixture/chat.ts"
import { dateKey } from "../fixture/date-key.ts"

vi.mock("../../src/server/diary/adapter/diary.ts", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeDiaryReply: () => Promise.reject(new RangeError("架空の失敗の文")),
}))

describe("wireAchievement の writeDiaryReply", () => {
  it("書きが投げたら failed を返し、足跡にひとことの文面を含めない", async () => {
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
    const { rpc } = wireAchievement(
      {
        cwd: "/fictional",
        now: () => 1_000,
        inheritedEnv: {},
        driver: { kind: "sdk" },
        chatArchive: NOOP_CHAT_ARCHIVE,
        throwawayQuery: () => undefined,
      },
      cache,
      log,
    )

    expect(
      await rpc.writeDiaryReply({ date: dateKey("2026-09-23"), body: "架空のひとことの文面" }),
    ).toBe("failed")
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      flow: "swallowed-failure",
      place: { feature: "achievement", place: "write-diary-reply" },
      errorName: "RangeError",
    })
    expect(JSON.stringify(entries)).not.toContain("架空のひとことの文面")
    expect(JSON.stringify(entries)).not.toContain("架空の失敗の文")
  })
})
