import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { tsukumoHomePath } from "../../../../src/server/adapter/tsukumo-home.ts"
import {
  appendDiaryParagraph,
  readDiaryDayWithRecent,
  writeDiaryReply,
} from "../../../../src/server/diary/adapter/diary.ts"
import type { DiaryDayRead } from "../../../../src/shared/achievement/achievement.ts"
import type { DateKey } from "../../../../src/shared/diary/date-key.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import { initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const DAY_19 = dateKey("2026-09-19")
const DAY_20 = dateKey("2026-09-20")
const DAY_22 = dateKey("2026-09-22")
const DAY_23 = dateKey("2026-09-23")
const DAY_24 = dateKey("2026-09-24")

const root = useTempDir("diary-recent-reply")
let repository: string
let diary: string

beforeEach(async () => {
  repository = join(root(), "repository")
  diary = tsukumoHomePath("diary", join(root(), "home"))
  await initGitRepository(repository)
})

async function writeDay(date: DateKey, reply?: string): Promise<void> {
  await appendDiaryParagraph(
    repository,
    {
      date,
      writtenAtEpochMilliseconds: 1_700_000_000_000,
      body: `架空の本文 ${date}`,
      expression: "default",
      writer: { pack: characterPackName("tsukumo"), name: "つくも" },
      bookmark: { kind: "none" as const },
    },
    diary,
  )
  if (reply !== undefined) {
    await writeDiaryReply(
      repository,
      { date, body: reply, writtenAtEpochMilliseconds: 1_700_000_001_000 },
      diary,
    )
  }
}

function knownDay(date: DateKey): DiaryDayRead {
  return {
    achievement: {
      kind: "known",
      date,
      today: date,
      doneTasks: [],
      graduations: [],
      milestones: [],
      diary: { kind: "none" },
    },
    materialTasks: [],
  }
}

describe("readDiaryDayWithRecent のひとこと", () => {
  it("直近の日記の日のひとこと1件を、白紙の日を飛ばして拾う", async () => {
    await writeDay(DAY_20, "架空の古いひとこと")
    await writeDay(DAY_22, "架空の直近のひとこと")

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_24), diary)

    expect(read.recentDiaryReply).toBe("架空の直近のひとこと")
  })

  it("直近の日記にひとこと無しなら、より前の日のひとことがあっても欄を足さない", async () => {
    await writeDay(DAY_19, "架空のさらに前のひとこと")
    await writeDay(DAY_22)

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read.recentDiaryParagraph).toBe(`架空の本文 ${DAY_22}`)
    expect(read).not.toHaveProperty("recentDiaryReply")
  })

  it("対象の日と、それより後の日のひとことは拾わない", async () => {
    await writeDay(DAY_22)
    await writeDay(DAY_23, "架空の同じ日のひとこと")
    await writeDay(DAY_24, "架空の後の日のひとこと")

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read).not.toHaveProperty("recentDiaryReply")
  })

  it("直近の日記が無いときは欄を足さない", async () => {
    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read).not.toHaveProperty("recentDiaryReply")
    expect(read).not.toHaveProperty("recentDiaryParagraph")
  })

  it("直近の日記が読めないときは欄を足さない", async () => {
    await writeDay(DAY_22, "架空のひとこと")
    const dir = join(diary, readdirSync(diary)[0] ?? "")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${DAY_22}.json`), "{壊れた")

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read).not.toHaveProperty("recentDiaryReply")
  })
})
