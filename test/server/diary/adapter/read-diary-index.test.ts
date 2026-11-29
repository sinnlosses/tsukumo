import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { tsukumoHomePath } from "../../../../src/server/adapter/tsukumo-home.ts"
import {
  appendDiaryParagraph,
  readDiaryDay,
  readDiaryIndex,
} from "../../../../src/server/diary/adapter/diary.ts"
import type { DateKey } from "../../../../src/shared/diary/date-key.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import { initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const DAY_20 = dateKey("2026-09-20")
const DAY_21 = dateKey("2026-09-21")
const DAY_22 = dateKey("2026-09-22")

const root = useTempDir("diary-index")
let repository: string
let diary: string

beforeEach(async () => {
  repository = join(root(), "repository")
  diary = tsukumoHomePath("diary", join(root(), "home"))
  await initGitRepository(repository)
})

function paragraphInput(date: DateKey, dayName?: string) {
  return {
    date,
    writtenAtEpochMilliseconds: 1_700_000_000_000,
    body: "架空の本文",
    expression: "default",
    writer: { pack: characterPackName("tsukumo"), name: "つくも" },
    bookmark: { kind: "none" as const },
    ...(dayName === undefined ? {} : { dayName }),
  }
}

describe("readDiaryIndex", () => {
  it("日記の無いリポジトリは空の並び", async () => {
    expect(await readDiaryIndex(repository, diary)).toEqual([])
  })

  it("名前のある日・名前を書く前の日記・読めない日記を、新しい順に並べる", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_20), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_21, "架空の名前"), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_22, "壊す日"), diary)
    const directory = join(diary, readdirSync(diary)[0] ?? "")
    writeFileSync(join(directory, `${DAY_22}.json`), "{壊れた")
    expect((await readDiaryDay(repository, DAY_22, diary)).kind).toBe("unreadable")

    expect(await readDiaryIndex(repository, diary)).toEqual([
      { date: DAY_22 },
      { date: DAY_21, dayName: "架空の名前" },
      { date: DAY_20 },
    ])
  })

  it("置き場だけがあって日記が無くても空の並び", async () => {
    mkdirSync(diary, { recursive: true })

    expect(await readDiaryIndex(repository, diary)).toEqual([])
  })
})
