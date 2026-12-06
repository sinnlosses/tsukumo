import { describe, expect, it } from "vitest"

import {
  achievementReads,
  type AchievementReadPorts,
  type ReadAchievementCalendarResult,
  type ReadAchievementResult,
  type ReadDiaryDayMaterialResult,
} from "../../../../src/server/achievement/core/achievement-read.ts"
import type { DailyAchievement } from "../../../../src/shared/achievement/achievement.ts"
import type { DateKey } from "../../../../src/shared/diary/date-key.ts"
import { dateKey } from "../../../fixture/date-key.ts"

const TODAY = dateKey("2026-09-24")
const PAST = dateKey("2026-09-23")
const FUTURE = dateKey("2026-09-30")

function knownAchievement(date: DateKey, today: DateKey, doneCount: number): DailyAchievement {
  return {
    kind: "known",
    date,
    today,
    doneTasks: Array.from({ length: doneCount }, (_, index) => ({
      id: `T-${index + 1}`,
      summary: `架空のタスク${index + 1}`,
    })),
    graduations: [],
    milestones: [],
    diary: { kind: "none" },
  }
}

/** Beads も日記も読める架空のリポジトリ。今日だけ3件終えていて、PAST の日記だけが読めない。 */
function fictionalPorts(overrides: Partial<AchievementReadPorts> = {}): AchievementReadPorts {
  return {
    today: () => TODAY,
    readAchievement: (date, today) =>
      Promise.resolve({
        kind: "ok",
        achievement: knownAchievement(date, today, date === today ? 3 : 1),
      }),
    readAchievementCalendar: (today) =>
      Promise.resolve({
        kind: "ok",
        calendar: { kind: "known", today, days: [], diaryDates: [] },
      }),
    readDiaryDayMaterial: (date, today) =>
      Promise.resolve({
        kind: "ok",
        day: { achievement: knownAchievement(date, today, 1), materialTasks: [] },
      }),
    readDiaryDay: (date) => Promise.resolve({ kind: date === PAST ? "unreadable" : "none" }),
    listDiaryDates: () => Promise.resolve([PAST]),
    readDiaryDayWithRecent: (day) =>
      Promise.resolve({ ...day, recentDiaryParagraph: "架空の前の日の最後" }),
    ...overrides,
  }
}

describe("achievementReads", () => {
  it("今日を決められない日は、1日ぶん・暦は unavailable、振り返りの材料は無し、今日の数は unknown", async () => {
    const reads = achievementReads(fictionalPorts({ today: () => undefined }))

    expect(await reads.readDay({ kind: "today" })).toEqual({ kind: "unavailable" })
    expect(await reads.readCalendar()).toEqual({ kind: "unavailable" })
    expect(await reads.readReflectionDay(PAST)).toBeUndefined()
    expect(await reads.readDoneToday()).toEqual({ kind: "unknown" })
  })

  it("日付が変わったら、次の読みは新しい今日で読む", async () => {
    let today = PAST
    const reads = achievementReads(fictionalPorts({ today: () => today }))

    const before = await reads.readDay({ kind: "today" })
    today = TODAY
    const after = await reads.readDay({ kind: "today" })

    expect(before).toMatchObject({ achievement: { date: PAST, today: PAST } })
    expect(after).toMatchObject({ achievement: { date: TODAY, today: TODAY } })
  })
})

describe("achievementReads の readDay", () => {
  it("選んだ日の成果に、その日の日記の状態を合わせる", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readDay({ kind: "chosen", date: PAST })).toEqual({
      kind: "ok",
      achievement: { ...knownAchievement(PAST, TODAY, 1), diary: { kind: "unreadable" } },
    })
  })

  it("今日より先を選んだら、今日の成果を読む", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readDay({ kind: "chosen", date: FUTURE })).toMatchObject({
      kind: "ok",
      achievement: { kind: "known", date: TODAY, doneTasks: { length: 3 } },
    })
  })

  it.each<ReadAchievementResult>([
    { kind: "ok", achievement: { kind: "unknown" } },
    { kind: "unavailable" },
  ])("成果が known でなければ日記を合わせずにそのまま返す（$kind）", async (result) => {
    const reads = achievementReads(
      fictionalPorts({ readAchievement: () => Promise.resolve(result) }),
    )

    expect(await reads.readDay({ kind: "chosen", date: PAST })).toEqual(result)
  })
})

describe("achievementReads の readCalendar", () => {
  it("灯りの暦に、日記のある日の一覧を合わせる", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readCalendar()).toEqual({
      kind: "ok",
      calendar: { kind: "known", today: TODAY, days: [], diaryDates: [PAST] },
    })
  })

  it.each<ReadAchievementCalendarResult>([
    { kind: "ok", calendar: { kind: "unknown" } },
    { kind: "unavailable" },
  ])("暦が known でなければ日記のある日を合わせずにそのまま返す（$kind）", async (result) => {
    const reads = achievementReads(
      fictionalPorts({ readAchievementCalendar: () => Promise.resolve(result) }),
    )

    expect(await reads.readCalendar()).toEqual(result)
  })
})

describe("achievementReads の readReflectionDay", () => {
  it("材料を読めた日は、直近の日記を合わせて返す", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readReflectionDay(PAST)).toEqual({
      achievement: knownAchievement(PAST, TODAY, 1),
      materialTasks: [],
      recentDiaryParagraph: "架空の前の日の最後",
    })
  })

  it("今日より先の日も今日へ丸めずに読む", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readReflectionDay(FUTURE)).toMatchObject({
      achievement: { date: FUTURE, today: TODAY },
    })
  })

  it.each<ReadDiaryDayMaterialResult>([{ kind: "unknown" }, { kind: "unavailable" }])(
    "材料を読めない日は無し（$kind）",
    async (result) => {
      const reads = achievementReads(
        fictionalPorts({ readDiaryDayMaterial: () => Promise.resolve(result) }),
      )

      expect(await reads.readReflectionDay(PAST)).toBeUndefined()
    },
  )
})

describe("achievementReads の readDoneToday", () => {
  it("今日の成果が known なら、今日終えたタスクの数を返す", async () => {
    const reads = achievementReads(fictionalPorts())

    expect(await reads.readDoneToday()).toEqual({ kind: "known", count: 3 })
  })

  it.each<ReadAchievementResult>([
    { kind: "ok", achievement: { kind: "unknown" } },
    { kind: "unavailable" },
  ])("今日の成果が known でなければ unknown（$kind）", async (result) => {
    const reads = achievementReads(
      fictionalPorts({ readAchievement: () => Promise.resolve(result) }),
    )

    expect(await reads.readDoneToday()).toEqual({ kind: "unknown" })
  })
})
