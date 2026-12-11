import { chmodSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { isoWithOffset } from "../../../../src/server/adapter/local-time.ts"
import { tsukumoHomePath } from "../../../../src/server/adapter/tsukumo-home.ts"
import {
  appendDiaryParagraph,
  listDiaryDates,
  readDiaryDay,
  readDiaryDayWithRecent,
  writeDiaryReply,
} from "../../../../src/server/diary/adapter/diary.ts"
import type { DiaryDayRead } from "../../../../src/shared/achievement/achievement.ts"
import type { DateKey } from "../../../../src/shared/diary/date-key.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"
import { initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const DAY_20 = dateKey("2026-09-20")
const DAY_22 = dateKey("2026-09-22")
const DAY_23 = dateKey("2026-09-23")

// 本物の `git` を起こす（リポジトリの見分けそのものが検査の対象）。リポジトリとホームは
// 一時ディレクトリに毎回作る。

const root = useTempDir("diary")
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
    writtenAtEpochMilliseconds: 1_700_000_000_000,
    body,
    expression: "default",
    writer: WRITER,
    bookmark: { kind: "none" as const },
  }
}

describe("appendDiaryParagraph / readDiaryDay", () => {
  it("書いていない日は none", async () => {
    expect(await readDiaryDay(repository, DAY_23, diary)).toEqual({ kind: "none" })
  })

  it("書いたら読める（1段落）", async () => {
    const saved = await appendDiaryParagraph(
      repository,
      paragraphInput(DAY_23, "架空の本文1"),
      diary,
    )

    expect(saved).toBe(true)
    const status = await readDiaryDay(repository, DAY_23, diary)
    expect(status.kind).toBe("written")
    if (status.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(status.diary.paragraphs).toEqual([
      {
        writtenAt: isoWithOffset(1_700_000_000_000),
        body: "架空の本文1",
        expression: "default",
        writer: WRITER,
      },
    ])
    expect(status.diary.bookmark).toEqual({ kind: "none" })
  })

  it("同じ日に2回書くと段落が足され、しおりは新しいほうに差し替わる", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文1"), diary)
    await appendDiaryParagraph(
      repository,
      {
        ...paragraphInput(DAY_23, "架空の本文2"),
        bookmark: { kind: "placed", taskId: "T-1", summary: "架空のタスク", reason: "架空の理由" },
      },
      diary,
    )

    const status = await readDiaryDay(repository, DAY_23, diary)
    if (status.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(status.diary.paragraphs.map((paragraph) => paragraph.body)).toEqual([
      "架空の本文1",
      "架空の本文2",
    ])
    expect(status.diary.bookmark).toEqual({
      kind: "placed",
      taskId: "T-1",
      summary: "架空のタスク",
      reason: "架空の理由",
    })
  })

  it("この日の名前とできるようになったことを保存して読み直すと同じ値、書き足しで新しいほうに差し替わる", async () => {
    const first = [{ taskId: "T-1", text: "架空その1", summary: "架空のタスク1" }]
    const second = [{ taskId: "T-2", text: "架空その2", summary: "架空のタスク2" }]
    await appendDiaryParagraph(
      repository,
      { ...paragraphInput(DAY_23, "架空の本文1"), dayName: "架空の日", abilities: first },
      diary,
    )
    const afterFirst = await readDiaryDay(repository, DAY_23, diary)
    if (afterFirst.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(afterFirst.diary.version).toBe(1)
    expect(afterFirst.diary.dayName).toBe("架空の日")
    expect(afterFirst.diary.abilities).toEqual(first)

    await appendDiaryParagraph(
      repository,
      { ...paragraphInput(DAY_23, "架空の本文2"), dayName: "別の日", abilities: second },
      diary,
    )
    const afterSecond = await readDiaryDay(repository, DAY_23, diary)
    if (afterSecond.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(afterSecond.diary.dayName).toBe("別の日")
    expect(afterSecond.diary.abilities).toEqual(second)

    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文3"), diary)
    const afterThird = await readDiaryDay(repository, DAY_23, diary)
    if (afterThird.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(afterThird.diary).not.toHaveProperty("dayName")
    expect(afterThird.diary).not.toHaveProperty("abilities")
  })

  it("git リポジトリでなければ保存できない・読めない", async () => {
    const notARepository = join(root(), "not-a-repository")
    mkdirSync(notARepository)

    expect(
      await appendDiaryParagraph(notARepository, paragraphInput(DAY_23, "架空の本文"), diary),
    ).toBe(false)
    expect(await readDiaryDay(notARepository, DAY_23, diary)).toEqual({ kind: "none" })
  })
})

const STORED_DIARY = {
  version: 1,
  date: "2026-09-23",
  dayName: "架空の日の名前",
  paragraphs: [
    {
      writtenAt: isoWithOffset(1_600_000_000_000),
      body: "架空の1段落目",
      expression: "default",
      writer: { pack: "tsukumo", name: "つくも" },
    },
    {
      writtenAt: isoWithOffset(1_600_000_100_000),
      body: "架空の2段落目",
      expression: "default",
      writer: { pack: "tsukumo", name: "つくも" },
    },
  ],
  bookmark: { kind: "none" },
  reply: { writtenAt: isoWithOffset(1_600_000_200_000), body: "架空のひとこと" },
}

/** 保存先を作るために1回書いてから、そのファイルを `content` で置き換えてパスを返す。 */
async function seedDiaryFile(date: DateKey, content: string): Promise<string> {
  await appendDiaryParagraph(repository, paragraphInput(date, "置き換える前の本文"), diary)
  const repositoryDirName = readdirSync(diary)[0]
  if (repositoryDirName === undefined) {
    throw new Error("保存先ができていない")
  }
  const path = join(diary, repositoryDirName, `${date}.json`)
  writeFileSync(path, content)
  return path
}

describe("読めない既存の日記", () => {
  it.each([
    { label: "JSON が壊れている", content: "これは JSON ではない", mode: 0o644 },
    {
      label: "版が違う",
      content: JSON.stringify({ ...STORED_DIARY, version: 2 }),
      mode: 0o644,
    },
    { label: "読み取りの権限が無い", content: JSON.stringify(STORED_DIARY), mode: 0o000 },
  ])(
    "$label 日記は unreadable と読み、書き足しもひとことも元のファイルを変えない",
    async ({ content, mode }) => {
      const path = await seedDiaryFile(DAY_23, content)
      chmodSync(path, mode)
      try {
        expect(await readDiaryDay(repository, DAY_23, diary)).toEqual({ kind: "unreadable" })
        expect(
          await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の書き足し"), diary),
        ).toBe(false)
        expect(
          await writeDiaryReply(
            repository,
            {
              date: DAY_23,
              body: "架空の新しいひとこと",
              writtenAtEpochMilliseconds: 1_700_000_000_000,
            },
            diary,
          ),
        ).toBe("unreadable")
        expect(statSync(path).mode & 0o777).toBe(mode)
      } finally {
        chmodSync(path, 0o644)
      }
      expect(readFileSync(path, "utf8")).toBe(content)
    },
  )
})

describe("最上位の知らない欄", () => {
  it("ひとことを書いても知らない欄が残る", async () => {
    const path = await seedDiaryFile(
      DAY_23,
      JSON.stringify({ ...STORED_DIARY, mood: "架空の気分" }),
    )

    const result = await writeDiaryReply(
      repository,
      { date: DAY_23, body: "直した架空のひとこと", writtenAtEpochMilliseconds: 1_700_000_000_000 },
      diary,
    )

    expect(result).toBe("saved")
    expect(JSON.parse(readFileSync(path, "utf8"))).toMatchObject({
      mood: "架空の気分",
      reply: { body: "直した架空のひとこと" },
    })
  })

  it("段落を書き足しても知らない欄が残る", async () => {
    const path = await seedDiaryFile(
      DAY_23,
      JSON.stringify({ ...STORED_DIARY, mood: "架空の気分" }),
    )

    const saved = await appendDiaryParagraph(
      repository,
      paragraphInput(DAY_23, "架空の3段落目"),
      diary,
    )

    expect(saved).toBe(true)
    const stored: unknown = JSON.parse(readFileSync(path, "utf8"))
    expect(stored).toMatchObject({ mood: "架空の気分" })
    expect(stored).toHaveProperty("paragraphs.length", 3)
  })
})

describe("listDiaryDates", () => {
  it("日記の無いリポジトリは空", async () => {
    expect(await listDiaryDates(repository, diary)).toEqual([])
  })

  it("日記のある日を新しい順に返す", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_20, "架空の本文"), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_22, "架空の本文"), diary)

    expect(await listDiaryDates(repository, diary)).toEqual([DAY_23, DAY_22, DAY_20])
  })
})

describe("readDiaryDayWithRecent", () => {
  const knownDay = (date: DateKey): DiaryDayRead => ({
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
  })

  it("前の日が2つあるときはいちばん新しい日を選び、その日の最後の段落を取る", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_20, "架空の古い日"), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_22, "架空の前の日の1段落目"), diary)
    await appendDiaryParagraph(repository, paragraphInput(DAY_22, "架空の前の日の2段落目"), diary)

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read.recentDiaryParagraph).toBe("架空の前の日の2段落目")
    expect(read.achievement).toMatchObject({ diary: { kind: "none" } })
  })

  it("同じ日だけの日記では欄を足さず、その日の日記を合わせる", async () => {
    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "架空の本文"), diary)

    const read = await readDiaryDayWithRecent(repository, knownDay(DAY_23), diary)

    expect(read).not.toHaveProperty("recentDiaryParagraph")
    expect(read.achievement).toMatchObject({ diary: { kind: "written" } })
  })

  it("成果が unknown ならそのまま返す", async () => {
    const day: DiaryDayRead = { achievement: { kind: "unknown" }, materialTasks: [] }

    expect(await readDiaryDayWithRecent(repository, day, diary)).toBe(day)
  })
})

describe("リポジトリの見分け", () => {
  it("別のリポジトリの同じ日は混ざらない", async () => {
    const other = join(root(), "other-repository")
    await initGitRepository(other)

    await appendDiaryParagraph(repository, paragraphInput(DAY_23, "こちらのリポジトリ"), diary)
    await appendDiaryParagraph(other, paragraphInput(DAY_23, "あちらのリポジトリ"), diary)

    const fromRepository = await readDiaryDay(repository, DAY_23, diary)
    const fromOther = await readDiaryDay(other, DAY_23, diary)
    if (fromRepository.kind !== "written" || fromOther.kind !== "written") {
      throw new Error("written ではなかった")
    }
    expect(fromRepository.diary.paragraphs[0]?.body).toBe("こちらのリポジトリ")
    expect(fromOther.diary.paragraphs[0]?.body).toBe("あちらのリポジトリ")
  })
})
