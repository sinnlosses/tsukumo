import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import {
  appendDiaryParagraph,
  readDiaryDayWithRecent,
  writeDiaryReply,
} from "../../src/server/diary/adapter/diary.ts"
import { buildDiaryWriteRequest } from "../../src/server/diary/core/diary-request.ts"
import type { DiaryDayRead } from "../../src/shared/achievement/achievement.ts"
import type { DateKey } from "../../src/shared/diary/date-key.ts"
import { characterPackName } from "../fixture/character.ts"
import { dateKey } from "../fixture/date-key.ts"
import { initGitRepository } from "../fixture/git-repository.ts"
import { useTempDir } from "../fixture/temp-dir.ts"

const PREVIOUS = dateKey("2026-09-22")
const TARGET = dateKey("2026-09-23")

const root = useTempDir("achievement-reply-request")

function targetDay(date: DateKey): DiaryDayRead {
  return {
    achievement: {
      kind: "known",
      date,
      today: dateKey("2026-09-24"),
      doneTasks: [{ id: "T-1", summary: "架空のタスク" }],
      graduations: [],
      milestones: [],
      diary: { kind: "none" },
    },
    materialTasks: [
      {
        id: "T-1",
        summary: "架空のタスク",
        closedAtEpochMilliseconds: 0,
        closedAtLabel: "09:00",
        dropped: false,
        fromDraft: false,
      },
    ],
  }
}

async function setUp() {
  const repository = join(root(), "repository")
  const diary = tsukumoHomePath("diary", join(root(), "home"))
  await initGitRepository(repository)
  await appendDiaryParagraph(
    repository,
    {
      date: PREVIOUS,
      writtenAtEpochMilliseconds: 1_700_000_000_000,
      body: "架空の前の日の本文",
      expression: "default",
      writer: { pack: characterPackName("tsukumo"), name: "つくも" },
      bookmark: { kind: "none" as const },
    },
    diary,
  )
  return { repository, diary }
}

describe("日記の依頼文に載るひとこと", () => {
  it("保存したひとことが、読みを通って依頼文の requestText に載る", async () => {
    const { repository, diary } = await setUp()
    await writeDiaryReply(
      repository,
      { date: PREVIOUS, body: "架空のひとこと", writtenAtEpochMilliseconds: 1_700_000_001_000 },
      diary,
    )

    const result = await buildDiaryWriteRequest(TARGET, "架空のモデル", () =>
      readDiaryDayWithRecent(repository, targetDay(TARGET), diary),
    )

    expect(result.kind === "request" ? result.request.requestText : "").toContain("架空のひとこと")
  })

  it("ひとこと無しの依頼文には見出しが出ない", async () => {
    const { repository, diary } = await setUp()

    const result = await buildDiaryWriteRequest(TARGET, "架空のモデル", () =>
      readDiaryDayWithRecent(repository, targetDay(TARGET), diary),
    )

    expect(result.kind === "request" ? result.request.requestText : "").not.toContain(
      "利用者がその日記に返したひとこと",
    )
  })
})
