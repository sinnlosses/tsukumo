import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  createAchievementCache as createCacheWith,
  readAchievement,
  readAchievementCalendar,
  readDiaryDayMaterial,
  type AchievementCache,
  type ReadIssueBodies,
} from "../../../../src/server/achievement/adapter/closed-issue.ts"
import type {
  ReadAchievementCalendarResult,
  ReadAchievementResult,
} from "../../../../src/server/achievement/core/achievement-read.ts"
import type {
  BeadsIssuesReader,
  BeadsOutcome,
  BeadsStampKey,
} from "../../../../src/server/repository/adapter/beads/beads-port.ts"
import type * as BeadsAdapter from "../../../../src/server/repository/adapter/beads/beads.ts"
import {
  beadsOutcomeOf,
  type BeadsStamp,
} from "../../../../src/server/repository/adapter/beads/beads.ts"
import { readBeadsIssues } from "../../../../src/server/repository/adapter/beads/beads.ts"
import { createTaskBeadsSource } from "../../../../src/server/repository/adapter/task/task-beads-source.ts"
import type { AchievementCalendar } from "../../../../src/shared/achievement/achievement-calendar.ts"
import type { DailyAchievement } from "../../../../src/shared/achievement/achievement.ts"
import {
  createShareClock,
  testBeadsIssueShare,
  useShareDir,
  type ShareClock,
} from "../../../fixture/beads-issue-share.ts"
import { dateKey } from "../../../fixture/date-key.ts"

/** 印が動かなくても読み直す間隔（`BEADS_REREAD_INTERVAL_MS`）。 */
const REREAD_INTERVAL_MS = 60_000

// 取り込み口（`bd list`・`bd where`・印）のフェイク。課題は架空のものだけ。
// 課題の読みは部屋の間で分ける本物の読みに、数える代役の `bd list` を渡したもの（テストごとに作り直す）。
const fakeIntake = vi.hoisted(
  (): {
    workspace: "found" | "missing"
    failed: boolean
    stamp?: string
    listCalls: number
    issues: readonly unknown[]
    readIssues?: BeadsIssuesReader
  } => ({ workspace: "found", failed: false, stamp: undefined, listCalls: 0, issues: [] }),
)

vi.mock("../../../../src/server/repository/adapter/beads/beads.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof BeadsAdapter>()
  const fakeRead: BeadsIssuesReader = (cwd, stamp) =>
    fakeIntake.readIssues?.(cwd, stamp) ?? Promise.resolve({ kind: "failed" })
  return { ...actual, readBeadsIssues: fakeRead }
})

const shareDir = useShareDir()
let shareClock: ShareClock = createShareClock()

function listFakeIssues(): Promise<BeadsOutcome> {
  fakeIntake.listCalls += 1
  return Promise.resolve(
    fakeIntake.failed ? { kind: "failed" } : beadsOutcomeOf(JSON.stringify(fakeIntake.issues)),
  )
}

function stampKeyOf(commit: string): BeadsStampKey {
  return { workspace: "/repo-fake/.beads", commit }
}

function readFakeBeadsStamp(): Promise<BeadsStamp> {
  const { stamp } = fakeIntake
  return Promise.resolve(
    fakeIntake.workspace === "found"
      ? { kind: "present", stamp: stamp === undefined ? undefined : stampKeyOf(stamp) }
      : { kind: "missing" },
  )
}

function createAchievementCache(cwd: string): AchievementCache {
  return createCacheWith(cwd, readFakeBeadsStamp)
}

beforeEach(() => {
  fakeIntake.workspace = "found"
  fakeIntake.failed = false
  fakeIntake.stamp = undefined
  fakeIntake.listCalls = 0
  fakeIntake.issues = []
  shareClock = createShareClock()
  fakeIntake.readIssues = testBeadsIssueShare({
    dir: shareDir,
    clock: shareClock,
    listIssues: listFakeIssues,
  })
})

const REPOSITORY = "/repo-fake"

// 木曜。今週の月曜からその4週前の月曜までが暦の範囲になる。
const TODAY = dateKey("2026-09-24")

/**
 * `date`（`YYYY-MM-DD`）の `hhmm` を、`readAchievement` が読む `Temporal.Now.timeZoneId()` と同じゾーンのローカル時刻として、オフセット付き ISO に直す。
 * 単体テストのプロセスは `TZ` が `UTC` に固定されるので、`+09:00` のような固定のオフセットは使わない。
 */
function isoDateAt(date: string, hhmm: string): string {
  return Temporal.PlainDateTime.from(`${date}T${hhmm}:00`)
    .toZonedDateTime(Temporal.Now.timeZoneId())
    .toString({ timeZoneName: "never" })
}

/** `bd export` の1行の形の課題。時刻はローカル時刻の `date` の `hhmm`。 */
function issue(
  id: string,
  title: string,
  created: readonly [string, string],
  closed: readonly [string, string] | "open",
  labels: readonly string[] = [],
): Readonly<Record<string, unknown>> {
  return {
    id,
    title,
    status: closed === "open" ? "open" : "closed",
    created_at: isoDateAt(...created),
    ...(closed === "open" ? {} : { closed_at: isoDateAt(...closed) }),
    labels,
  }
}

/** 「読めた」前提のテストで使う。前提が崩れたら例外を投げて落とす（期待値の食い違いより先に、なぜ崩れたかが分かる）。 */
function known(result: ReadAchievementResult): Extract<DailyAchievement, { kind: "known" }> {
  if (result.kind !== "ok" || result.achievement.kind !== "known") {
    throw new Error("known な achievement ではなかった")
  }
  return result.achievement
}

/** {@link known} の暦の版。 */
function knownCalendar(
  result: ReadAchievementCalendarResult,
): Extract<AchievementCalendar, { kind: "known" }> {
  if (result.kind !== "ok" || result.calendar.kind !== "known") {
    throw new Error("known な calendar ではなかった")
  }
  return result.calendar
}

describe("readAchievement", () => {
  it("その日のうちに閉じた課題をラベルに依らず終えたタスクにし、前の日に閉じた・開いた課題は数えない", async () => {
    fakeIntake.issues = [
      issue("t-001", "前の日に済んだ", ["2026-09-20", "10:00"], ["2026-09-22", "18:00"]),
      issue("t-002", "今日済んだ", ["2026-09-01", "10:00"], ["2026-09-23", "18:00"]),
      issue("t-003", "やめた", ["2026-09-21", "10:00"], ["2026-09-23", "19:00"], ["cancelled"]),
      issue("t-004", "まだ", ["2026-09-21", "10:00"], "open"),
    ]

    const achievement = known(
      await readAchievement(dateKey("2026-09-23"), TODAY, createAchievementCache(REPOSITORY)),
    )

    expect(achievement).toMatchObject({
      doneTasks: [
        { id: "T-002", summary: "今日済んだ" },
        { id: "T-003", summary: "やめた" },
      ],
      graduations: [{ id: "T-002", registeredOn: "2026-09-01", days: 22 }],
      milestones: [],
    })
  })

  it("タスクの節目: 通算250件目（仮の刻み）に届いたタスクを返す", async () => {
    const before = Array.from({ length: 248 }, (_, index) =>
      issue(
        `t-${String(index + 1).padStart(3, "0")}`,
        `済み${String(index + 1)}`,
        ["2026-09-01", "10:00"],
        ["2026-09-22", "10:00"],
      ),
    )
    fakeIntake.issues = [
      ...before,
      issue("t-249", "今日1件目", ["2026-09-01", "10:00"], ["2026-09-23", "10:00"]),
      issue("t-250", "今日2件目（250件目）", ["2026-09-01", "10:00"], ["2026-09-23", "11:00"]),
    ]

    const achievement = known(
      await readAchievement(dateKey("2026-09-23"), TODAY, createAchievementCache(REPOSITORY)),
    )

    expect(achievement.milestones).toEqual([{ count: 250, taskId: "T-250" }])
  })

  it(".beads が無ければ「不明」", async () => {
    fakeIntake.workspace = "missing"

    expect(
      await readAchievement(dateKey("2026-09-23"), TODAY, createAchievementCache(REPOSITORY)),
    ).toEqual({
      kind: "ok",
      achievement: { kind: "unknown" },
    })
  })

  it(".beads があるのに bd が課題を読めなければ「取れなかった」", async () => {
    fakeIntake.failed = true

    expect(
      await readAchievement(dateKey("2026-09-23"), TODAY, createAchievementCache(REPOSITORY)),
    ).toEqual({
      kind: "unavailable",
    })
  })
})

describe("readDiaryDayMaterial", () => {
  const DAY = dateKey("2026-09-23")

  function seedDay(): void {
    fakeIntake.issues = [
      issue("t-002", "後に済んだ", ["2026-09-01", "10:00"], ["2026-09-23", "18:05"]),
      {
        ...issue("t-001", "先に済んだ", ["2026-09-01", "10:00"], ["2026-09-23", "09:30"]),
        metadata: { from_draft: "架空の印" },
      },
      {
        ...issue("t-003", "やめた", ["2026-09-21", "10:00"], ["2026-09-23", "19:00"]),
        close_reason: "cancelled",
      },
    ]
  }

  const bodies = (...entries: readonly (readonly [string, string])[]) =>
    beadsOutcomeOf(
      JSON.stringify(
        entries.map(([id, description]) => ({
          id,
          title: "架空",
          status: "closed",
          created_at: isoDateAt("2026-09-01", "10:00"),
          description,
        })),
      ),
    )

  async function material(readIssueBodies: ReadIssueBodies) {
    const result = await readDiaryDayMaterial(
      DAY,
      TODAY,
      createAchievementCache(REPOSITORY),
      readIssueBodies,
    )
    if (result.kind !== "ok") {
      throw new Error("読めるはず")
    }
    return result.day
  }

  it("閉じた時刻の順に、ローカルの HH:MM・区分・着手前の状況をつけて返す。本文は ID を並べた1回で読む", async () => {
    seedDay()
    const asked: (readonly string[])[] = []

    const day = await material((ids) => {
      asked.push(ids)
      return Promise.resolve(
        bodies(["t-001", "## 見出し\n\n架空の状況A。続き。"], ["t-002", "# だけ"]),
      )
    })

    expect(asked).toEqual([["t-001", "t-002", "t-003"]])
    expect(
      day.materialTasks.map((task) => [
        task.id,
        task.closedAtLabel,
        task.dropped,
        task.fromDraft,
        task.beforeState,
      ]),
    ).toEqual([
      ["T-001", "09:30", false, true, "架空の状況A。"],
      ["T-002", "18:05", false, false, undefined],
      ["T-003", "19:00", true, false, undefined],
    ])
  })

  it("画面へ配る成果には区分・着手前の状況を載せず、取り下げも数える", async () => {
    seedDay()

    const day = await material(() => Promise.resolve(bodies(["t-001", "架空の状況A。"])))

    expect(day.achievement).toMatchObject({
      doneTasks: [
        { id: "T-001", summary: "先に済んだ" },
        { id: "T-002", summary: "後に済んだ" },
        { id: "T-003", summary: "やめた" },
      ],
    })
    expect(JSON.stringify(day.achievement)).not.toMatch(/架空の状況A|dropped|fromDraft|beforeState/)
  })

  it.each<[string, ReadIssueBodies]>([
    ["失敗", () => Promise.resolve({ kind: "failed" })],
    ["時間切れ", () => Promise.resolve({ kind: "timed-out" })],
    [
      "例外",
      () => {
        throw new Error("架空の失敗")
      },
    ],
  ])("本文つきの読みが%sでも、区分と一覧は出し、着手前の状況だけ付けない", async (_, read) => {
    seedDay()

    const day = await material(read)

    expect(day.materialTasks.map((task) => [task.id, task.dropped, task.fromDraft])).toEqual([
      ["T-001", false, true],
      ["T-002", false, false],
      ["T-003", true, false],
    ])
    expect(day.materialTasks.every((task) => task.beforeState === undefined)).toBe(true)
  })
})

describe("readAchievementCalendar", () => {
  it("範囲（今日を含む週の月曜から4週前の月曜〜今日）の日ごとに、閉じた課題の数を返す", async () => {
    fakeIntake.issues = [
      issue("t-001", "範囲より前", ["2026-08-01", "10:00"], ["2026-08-23", "18:00"]),
      issue("t-002", "範囲の初日", ["2026-08-01", "10:00"], ["2026-08-24", "09:00"]),
      issue("t-003", "前の日1", ["2026-09-01", "10:00"], ["2026-09-23", "18:00"]),
      issue("t-004", "前の日2", ["2026-09-01", "10:00"], ["2026-09-23", "19:00"]),
      issue("t-005", "まだ", ["2026-09-01", "10:00"], "open"),
    ]

    const calendar = knownCalendar(
      await readAchievementCalendar(TODAY, createAchievementCache(REPOSITORY)),
    )

    expect(calendar.days[0]).toEqual({ date: "2026-08-24", count: 1 })
    expect(calendar.days.at(-1)).toEqual({ date: TODAY, count: 0 })
    expect(calendar.days.find((day) => day.date === "2026-09-23")).toEqual({
      date: "2026-09-23",
      count: 2,
    })
    expect(calendar.days.reduce((sum, day) => sum + day.count, 0)).toBe(3)
  })

  describe("一覧と同じ読みの共有（取り込み口のフェイク）", () => {
    beforeEach(() => {
      fakeIntake.stamp = "s1"
      fakeIntake.issues = [
        issue("t-001", "済んだ", ["2026-09-20", "10:00"], ["2026-09-23", "10:00"]),
      ]
    })

    const doneCount = async (cache: ReturnType<typeof createAchievementCache>): Promise<number> =>
      known(await readAchievement(dateKey("2026-09-23"), TODAY, cache)).doneTasks.length

    it("同じ印で一覧と成果を続けて読んでも、bd list は1回", async () => {
      const source = createTaskBeadsSource("/repo-shared", {
        readBeadsIssues,
        readBeadsStamp: () => Promise.resolve({ kind: "present", stamp: stampKeyOf("s1") }),
      })
      const cache = createAchievementCache("/repo-shared")

      await source.read()
      expect(await doneCount(cache)).toBe(1)

      expect(fakeIntake.listCalls).toBe(1)
    })

    it("見回りと成果に同じ印の読み手を渡すと、続けて読んでも印の読みは読んだ回数だけで bd list は1回", async () => {
      const readStamp = vi.fn<typeof readFakeBeadsStamp>(readFakeBeadsStamp)
      const source = createTaskBeadsSource("/repo-both", {
        readBeadsIssues,
        readBeadsStamp: readStamp,
      })
      const cache = createCacheWith("/repo-both", readStamp)

      await source.read()
      await doneCount(cache)

      expect(readStamp).toHaveBeenCalledTimes(2)
      expect(fakeIntake.listCalls).toBe(1)
    })

    it("印の読み手が missing を返せば bd list を打たず「不明」", async () => {
      const cache = createCacheWith("/repo-none", () => Promise.resolve({ kind: "missing" }))

      expect(await cache.readBeads()).toBe("missing")
      expect(fakeIntake.listCalls).toBe(0)
    })

    it("印が取れなければ毎回読み、読み終わるまで待つ", async () => {
      fakeIntake.stamp = undefined
      const cache = createAchievementCache("/repo-unstamped")
      expect(await doneCount(cache)).toBe(1)

      fakeIntake.issues = [
        ...fakeIntake.issues,
        issue("t-002", "あとで済んだ", ["2026-09-20", "10:00"], ["2026-09-23", "11:00"]),
      ]

      expect(await doneCount(cache)).toBe(2)
      expect(fakeIntake.listCalls).toBe(2)
    })

    it("印が変わると読み直し、前の結果を先に返して裏で新しい結果に替わる", async () => {
      const cache = createAchievementCache("/repo-changed")
      expect(await doneCount(cache)).toBe(1)

      fakeIntake.stamp = "s2"
      fakeIntake.issues = [
        ...fakeIntake.issues,
        issue("t-002", "あとで済んだ", ["2026-09-20", "10:00"], ["2026-09-23", "11:00"]),
      ]

      expect(await doneCount(cache)).toBe(1)
      await vi.waitFor(async () => expect(await doneCount(cache)).toBe(2))
    })

    describe("印が動かないとき", () => {
      const changeIssuesWithoutStamp = (): void => {
        fakeIntake.issues = [
          ...fakeIntake.issues,
          issue("t-002", "あとで済んだ", ["2026-09-20", "10:00"], ["2026-09-23", "11:00"]),
        ]
      }

      it("間隔の前は読み直さない", async () => {
        const cache = createAchievementCache("/repo-before")
        expect(await doneCount(cache)).toBe(1)
        changeIssuesWithoutStamp()

        shareClock.advance(REREAD_INTERVAL_MS - 1)

        expect(await doneCount(cache)).toBe(1)
        expect(fakeIntake.listCalls).toBe(1)
      })

      it("間隔が過ぎたら読み直し、前の結果を先に返して裏で新しい結果に替わる", async () => {
        const cache = createAchievementCache("/repo-due")
        expect(await doneCount(cache)).toBe(1)
        changeIssuesWithoutStamp()

        shareClock.advance(REREAD_INTERVAL_MS)

        expect(await doneCount(cache)).toBe(1)
        await vi.waitFor(async () => expect(await doneCount(cache)).toBe(2))
      })

      it("時計が戻ったら読み直す", async () => {
        const cache = createAchievementCache("/repo-back")
        expect(await doneCount(cache)).toBe(1)
        changeIssuesWithoutStamp()

        shareClock.advance(-10_000)

        expect(await doneCount(cache)).toBe(1)
        await vi.waitFor(async () => expect(await doneCount(cache)).toBe(2))
      })
    })
  })

  it(".beads が無ければ「不明」", async () => {
    fakeIntake.workspace = "missing"

    expect(await readAchievementCalendar(TODAY, createAchievementCache(REPOSITORY))).toEqual({
      kind: "ok",
      calendar: { kind: "unknown" },
    })
  })
})
