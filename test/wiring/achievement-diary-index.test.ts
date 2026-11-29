import { describe, expect, it, vi } from "vitest"

import { createAchievementCache } from "../../src/server/achievement/adapter/closed-issue.ts"
import type { DiagnosticLog } from "../../src/server/diagnostic/core/diagnostic.ts"
import type { DiagnosticEntry } from "../../src/shared/diagnostic/diagnostic-record.ts"
import { wireAchievement } from "../../src/wiring/achievement.ts"
import { NOOP_CHAT_ARCHIVE } from "../fixture/chat.ts"

vi.mock("../../src/server/diary/adapter/diary.ts", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readDiaryIndex: () => Promise.reject(new RangeError("架空の名前")),
}))

describe("wireAchievement の readDiaryIndex", () => {
  it("読みが投げたら空の一覧を返し、足跡に文面を含めない", async () => {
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

    expect(await rpc.readDiaryIndex()).toEqual([])
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      flow: "swallowed-failure",
      place: { feature: "achievement", place: "read-diary-index" },
      errorName: "RangeError",
    })
    expect(JSON.stringify(entries)).not.toContain("架空の名前")
  })
})
