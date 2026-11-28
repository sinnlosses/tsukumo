import { join } from "node:path"

import { beforeEach, describe, expect, it, vi } from "vitest"

import { createAchievementCache } from "../../src/server/achievement/adapter/closed-issue.ts"
import { appendDiaryParagraph } from "../../src/server/diary/adapter/diary.ts"
import type * as BeadsAdapter from "../../src/server/repository/adapter/beads/beads.ts"
import { wireAchievement } from "../../src/wiring/achievement.ts"
import { characterPackName } from "../fixture/character.ts"
import { NOOP_CHAT_ARCHIVE } from "../fixture/chat.ts"
import { dateKey } from "../fixture/date-key.ts"
import { initGitRepository } from "../fixture/git-repository.ts"
import { useTempDir } from "../fixture/temp-dir.ts"

const fakeIntake = vi.hoisted((): { issues: readonly unknown[] } => ({ issues: [] }))

vi.mock("../../src/server/repository/adapter/beads/beads.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof BeadsAdapter>()
  return {
    ...actual,
    readBeadsIssues: () =>
      Promise.resolve(actual.beadsOutcomeOf(JSON.stringify(fakeIntake.issues))),
  }
})

const root = useTempDir("wiring-achievement")
const WRITER = { pack: characterPackName("tsukumo"), name: "つくも" }

function localIso(date: string, hhmm: string): string {
  return Temporal.PlainDateTime.from(`${date}T${hhmm}:00`)
    .toZonedDateTime(Temporal.Now.timeZoneId())
    .toString({ timeZoneName: "never" })
}

beforeEach(() => {
  fakeIntake.issues = [
    {
      id: "t-001",
      title: "架空のタスク",
      status: "closed",
      created_at: localIso("2026-09-20", "10:00"),
      closed_at: localIso("2026-09-23", "18:00"),
      labels: [],
    },
  ]
})

async function setup() {
  const repository = join(root(), "repository")
  await initGitRepository(repository)
  vi.stubEnv("TSUKUMO_HOME", join(root(), "home"))
  const now = (): number => Temporal.Instant.from(localIso("2026-09-24", "12:00")).epochMilliseconds
  const cache = createAchievementCache(repository, now, () =>
    Promise.resolve({ kind: "present", stamp: "s1" }),
  )
  const { sessionCommands } = wireAchievement(
    {
      cwd: repository,
      now,
      inheritedEnv: {},
      driver: { kind: "sdk" },
      chatArchive: NOOP_CHAT_ARCHIVE,
      throwawayQuery: () => undefined,
    },
    cache,
    { append: () => {}, readRange: () => [] },
  )
  const write = (date: string, body: string) =>
    appendDiaryParagraph(repository, {
      date: dateKey(date),
      writtenAtEpochMilliseconds: 1_700_000_000_000,
      body,
      expression: "default",
      writer: WRITER,
      bookmark: { kind: "none" },
    })
  return { sessionCommands, write }
}

describe("wireAchievement の sessionCommands.readAchievementDay", () => {
  it("日記のある日は diary を written で返す", async () => {
    const { sessionCommands, write } = await setup()
    await write("2026-09-23", "架空の本文")

    const day = await sessionCommands.readAchievementDay(dateKey("2026-09-23"))

    expect(day?.achievement).toMatchObject({ kind: "known", diary: { kind: "written" } })
  })

  it("対象の日より前の日記があれば、その最後の段落を recentDiaryParagraph に載せる", async () => {
    const { sessionCommands, write } = await setup()
    await write("2026-09-21", "架空の前の日の1段落目")
    await write("2026-09-21", "架空の前の日の最後")

    const day = await sessionCommands.readAchievementDay(dateKey("2026-09-23"))

    expect(day?.recentDiaryParagraph).toBe("架空の前の日の最後")
  })

  it("前の日記が無い・同じ日だけのときは欄が無い", async () => {
    const { sessionCommands, write } = await setup()
    await write("2026-09-23", "架空の本文")

    const day = await sessionCommands.readAchievementDay(dateKey("2026-09-23"))

    expect(day).not.toHaveProperty("recentDiaryParagraph")
  })
})
