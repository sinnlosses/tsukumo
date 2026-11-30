import { describe, expect, it, vi } from "vitest"

import { wireFictionalAchievement } from "../fixture/wire-achievement.ts"

vi.mock("../../src/server/diary/adapter/diary.ts", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readDiaryIndex: () => Promise.reject(new RangeError("架空の名前")),
}))

describe("wireAchievement の readDiaryIndex", () => {
  it("読みが投げたら空の一覧を返し、足跡に文面を含めない", async () => {
    const { rpc, entries } = wireFictionalAchievement()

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
