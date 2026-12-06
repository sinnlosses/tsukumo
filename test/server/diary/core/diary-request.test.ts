import { describe, expect, it } from "vitest"

import { buildDiaryWriteRequest } from "../../../../src/server/diary/core/diary-request.ts"
import type { DiaryDayRead } from "../../../../src/shared/achievement/achievement.ts"
import { dateKey } from "../../../fixture/date-key.ts"

const DATE = dateKey("2026-09-23")

const DAY: DiaryDayRead = {
  achievement: {
    kind: "known",
    date: DATE,
    today: dateKey("2026-09-24"),
    doneTasks: [
      { id: "T-1", summary: "架空のタスク1" },
      { id: "T-2", summary: "架空のタスク2" },
    ],
    graduations: [],
    milestones: [],
    diary: { kind: "none" },
  },
  materialTasks: [
    {
      id: "T-1",
      summary: "架空のタスク1",
      closedAtEpochMilliseconds: 0,
      closedAtLabel: "09:00",
      dropped: false,
      fromDraft: false,
    },
    {
      id: "T-2",
      summary: "架空のタスク2",
      closedAtEpochMilliseconds: 60_000,
      closedAtLabel: "09:01",
      dropped: true,
      fromDraft: false,
    },
  ],
}

describe("buildDiaryWriteRequest", () => {
  it("doneTasks に材料の取り下げの印が載る", async () => {
    const result = await buildDiaryWriteRequest(DATE, "架空のモデル", () => Promise.resolve(DAY))

    expect(result.kind).toBe("request")
    if (result.kind === "request") {
      expect(result.request.doneTasks).toEqual([
        { id: "T-1", summary: "架空のタスク1", dropped: false },
        { id: "T-2", summary: "架空のタスク2", dropped: true },
      ])
    }
  })

  it("直近の日記のひとことが、依頼文の requestText に載る", async () => {
    const result = await buildDiaryWriteRequest(DATE, "架空のモデル", () =>
      Promise.resolve({ ...DAY, recentDiaryReply: "架空のひとこと" }),
    )

    expect(result.kind === "request" ? result.request.requestText : "").toContain("架空のひとこと")
  })

  it("ひとこと無しの依頼文には見出しが出ない", async () => {
    const result = await buildDiaryWriteRequest(DATE, "架空のモデル", () => Promise.resolve(DAY))

    expect(result).toMatchObject({ kind: "request" })
    expect(result.kind === "request" ? result.request.requestText : "").not.toContain(
      "利用者がその日記に返したひとこと",
    )
  })
})
