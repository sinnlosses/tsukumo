import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { isoWithOffset } from "../../../../src/server/adapter/local-time.ts"
import { tsukumoHomePath } from "../../../../src/server/adapter/tsukumo-home.ts"
import {
  appendDiaryParagraph,
  readDiaryDay,
  writeDiaryReply,
} from "../../../../src/server/diary/adapter/diary.ts"
import type { DateKey } from "../../../../src/shared/diary/date-key.ts"
import type { Diary } from "../../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import { initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const DAY_23 = dateKey("2026-09-23")
const DAY_24 = dateKey("2026-09-24")
const PARAGRAPH_AT = 1_700_000_000_000
const REPLY_AT = 1_700_000_100_000
const REWRITE_AT = 1_700_000_200_000

// 本物の `git` を起こす（日記の置き場はリポジトリの見分けで決まる）。リポジトリとホームは一時ディレクトリに毎回作る。

const root = useTempDir("diary-reply")
let repository: string
let diary: string

beforeEach(async () => {
  repository = join(root(), "repository")
  diary = tsukumoHomePath("diary", join(root(), "home"))
  await initGitRepository(repository)
})

const WRITER = { pack: characterPackName("tsukumo"), name: "つくも" }

function paragraphInput(date: DateKey, body: string) {
  return {
    date,
    writtenAtEpochMilliseconds: PARAGRAPH_AT,
    body,
    expression: "default",
    writer: WRITER,
    bookmark: { kind: "placed" as const, taskId: "T-1", summary: "架空の題", reason: "架空の理由" },
    dayName: "架空の日の名前",
    abilities: [{ taskId: "T-1", text: "架空のできること", summary: "架空の題" }],
  }
}

async function writtenDiary(date: DateKey): Promise<Diary> {
  const status = await readDiaryDay(repository, date, diary)
  if (status.kind !== "written") {
    throw new Error(`written ではなかった: ${status.kind}`)
  }
  return status.diary
}

function diaryFile(date: DateKey): string {
  const repositoryDirName = readdirSync(diary)[0]
  if (repositoryDirName === undefined) {
    throw new Error("置き場ができていない")
  }
  return join(diary, repositoryDirName, `${date}.json`)
}

describe("writeDiaryReply", () => {
  it("ひとことの無い日記へ書くと、渡した時刻と文で読め、ほかの欄は変わらない", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    const before = await writtenDiary(DAY_23)

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    expect(result).toBe("saved")
    const after = await writtenDiary(DAY_23)
    expect(after.reply).toEqual({ writtenAt: isoWithOffset(REPLY_AT), body: "架空のひとこと" })
    expect(after.paragraphs).toEqual(before.paragraphs)
    expect(after.bookmark).toEqual(before.bookmark)
    expect(after.dayName).toBe(before.dayName)
    expect(after.abilities).toEqual(before.abilities)
  })

  it("書き直すと文と時刻が新しくなる", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    await writeDiaryReply(
      repository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "直した架空のひとこと", writtenAtEpochMilliseconds: REWRITE_AT },
      diary,
    )

    expect(result).toBe("saved")
    expect((await writtenDiary(DAY_23)).reply).toEqual({
      writtenAt: isoWithOffset(REWRITE_AT),
      body: "直した架空のひとこと",
    })
  })

  it("空の文で書くと欄が消える", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    await writeDiaryReply(
      repository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "", writtenAtEpochMilliseconds: REWRITE_AT },
      diary,
    )

    expect(result).toBe("saved")
    expect(Object.keys(await writtenDiary(DAY_23))).not.toContain("reply")
  })

  it("ひとことの無い日記へ空の文を送っても saved で、ファイルは変わらない", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    const before = readFileSync(diaryFile(DAY_23), "utf8")

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    expect(result).toBe("saved")
    expect(readFileSync(diaryFile(DAY_23), "utf8")).toBe(before)
  })

  it("日記の無い日は no-diary で、ファイルを作らない", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)

    const result = await writeDiaryReply(
      repository,
      { date: DAY_24, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    expect(result).toBe("no-diary")
    expect(existsSync(diaryFile(DAY_24))).toBe(false)
  })

  it("壊れたファイルは unreadable で、中身を変えない", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    const path = diaryFile(DAY_23)
    writeFileSync(path, "これは JSON ではない")

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    expect(result).toBe("unreadable")
    expect(readFileSync(path, "utf8")).toBe("これは JSON ではない")
  })

  it("リポジトリが見分けられないときは failed", async () => {
    const notARepository = join(root(), "not-a-repository")

    const result = await writeDiaryReply(
      notARepository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    expect(result).toBe("failed")
  })
})

describe("ひとことと書き足し", () => {
  it("ひとこと入りの日記へ段落を書き足しても、ひとことが残る", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文1"), diary)
    await writeDiaryReply(
      repository,
      { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
      diary,
    )

    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文2"), diary)

    const after = await writtenDiary(DAY_23)
    expect(after.paragraphs.map((paragraph) => paragraph.body)).toEqual([
      "架空の本文1",
      "架空の本文2",
    ])
    expect(after.reply).toEqual({ writtenAt: isoWithOffset(REPLY_AT), body: "架空のひとこと" })
  })

  it("書き足しと同時に書いたひとことが、書き足しの保存で消えない", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文1"), diary)

    const [, result] = await Promise.all([
      appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文2"), diary),
      writeDiaryReply(
        repository,
        { date: DAY_23, body: "架空のひとこと", writtenAtEpochMilliseconds: REPLY_AT },
        diary,
      ),
    ])

    expect(result).toBe("saved")
    const after = await writtenDiary(DAY_23)
    expect(after.paragraphs).toHaveLength(2)
    expect(after.reply?.body).toBe("架空のひとこと")
  })

  it("ひとことの欄を足す前の形のファイルも written で読める", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    const path = diaryFile(DAY_23)
    writeFileSync(
      path,
      JSON.stringify({
        version: 1,
        date: "2026-09-23",
        paragraphs: [
          {
            writtenAt: isoWithOffset(PARAGRAPH_AT),
            body: "架空の本文",
            expression: "default",
            writer: { pack: "tsukumo", name: "つくも" },
          },
        ],
        bookmark: { kind: "none" },
      }),
    )

    const status = await readDiaryDay(repository, DAY_23, diary)
    expect(status.kind).toBe("written")
  })
})
