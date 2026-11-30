import { describe, expect, it, vi } from "vitest"

import { dateKey } from "../fixture/date-key.ts"
import { wireFictionalAchievement } from "../fixture/wire-achievement.ts"

vi.mock("../../src/server/diary/adapter/diary.ts", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  writeDiaryReply: () => Promise.reject(new RangeError("架空の失敗の文")),
}))

describe("wireAchievement の writeDiaryReply", () => {
  it("書きが投げたら failed を返し、足跡にひとことの文面を含めない", async () => {
    const { rpc, entries } = wireFictionalAchievement()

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
