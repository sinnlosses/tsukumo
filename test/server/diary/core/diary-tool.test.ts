import { describe, expect, it } from "vitest"

import {
  createDiaryIntake,
  diaryArgumentHasBookmarkKey,
  type DiaryDay,
  type DiaryIntake,
} from "../../../../src/server/diary/core/diary-tool.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { dateKey } from "../../../fixture/date-key.ts"

// 保存の成否だけ差し替えられる偽の `save` を使い、実際のファイル I/O は別のテストで
// 確かめる。

const DAY: DiaryDay = {
  date: dateKey("2026-09-23"),
  doneTasks: [
    { id: "T-1", summary: "架空のタスク1", dropped: false },
    { id: "T-2", summary: "架空のタスク2", dropped: false },
    { id: "T-3", summary: "架空のタスク3", dropped: true },
  ],
}

const NO_TASK_DAY: DiaryDay = { date: dateKey("2026-09-24"), doneTasks: [] }

const ALL_DROPPED_DAY: DiaryDay = {
  date: dateKey("2026-09-25"),
  doneTasks: [{ id: "T-9", summary: "架空の取り下げ", dropped: true }],
}

const WRITER = { pack: characterPackName("tsukumo"), name: "つくも" }

const DEFAULT_ABILITIES = [{ taskId: "T-1", text: "架空のことができるようになった" }]

/** 欄を省いた呼び出しには、通る既定の名前と欄を補う。 */
function intakeOf(day: DiaryDay = DAY, saveResult = true) {
  const events: SessionEvent[] = []
  const saved: unknown[] = []
  const raw = createDiaryIntake(
    day,
    WRITER,
    () => 1_700_000_000_000,
    async (params) => {
      saved.push(params)
      return saveResult
    },
    (event) => events.push(event),
  )
  const intake = {
    submit: (submission: SubmissionInput) =>
      raw.submit({ dayName: "架空の日", abilities: DEFAULT_ABILITIES, ...submission }),
  }
  return { intake, events, saved }
}

type SubmissionInput = Omit<Parameters<DiaryIntake["submit"]>[0], "dayName" | "abilities"> &
  Partial<Pick<Parameters<DiaryIntake["submit"]>[0], "dayName" | "abilities">>

describe("createDiaryIntake", () => {
  it("正しい呼び出しは受け付けられ、diary-written が流れる", async () => {
    const { intake, events, saved } = intakeOf()

    const verdict = await intake.submit({
      body: "架空の本文。",
      expression: "proud",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    expect(verdict).toEqual({ kind: "accepted" })
    expect(events).toEqual([{ kind: "diary-written", date: "2026-09-23" }])
    expect(saved).toEqual([
      {
        date: "2026-09-23",
        writtenAtEpochMilliseconds: 1_700_000_000_000,
        body: "架空の本文。",
        expression: "proud",
        writer: WRITER,
        bookmark: { kind: "placed", taskId: "T-1", summary: "架空のタスク1", reason: "架空の理由" },
        dayName: "架空の日",
        abilities: [
          { taskId: "T-1", text: "架空のことができるようになった", summary: "架空のタスク1" },
        ],
      },
    ])
  })

  describe("この日の名前", () => {
    it("14字ちょうどは受け付ける", async () => {
      const { intake } = intakeOf()
      const verdict = await intake.submit({
        dayName: "あ".repeat(14),
        body: "架空の本文。",
        expression: "default",
        bookmark: { taskId: "T-1", reason: "架空の理由" },
      })
      expect(verdict.kind).toBe("accepted")
    })

    it.each([
      ["空", ""],
      ["空白だけ", "  "],
      ["改行を含む", "架空\nの日"],
      ["15字", "あ".repeat(15)],
    ])("%s は断る", async (_label, dayName) => {
      const { intake, saved } = intakeOf()
      const verdict = await intake.submit({
        dayName,
        body: "架空の本文。",
        expression: "default",
        bookmark: { taskId: "T-1", reason: "架空の理由" },
      })
      expect(verdict).toEqual({ kind: "rejected", text: expect.stringContaining("dayName") })
      expect(saved).toEqual([])
    })
  })

  describe("できるようになったこと", () => {
    const base = {
      body: "架空の本文。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    } as const

    it("3件まで受け付け、summary はタスクの題から写る", async () => {
      const day: DiaryDay = {
        ...DAY,
        doneTasks: [
          ...DAY.doneTasks.slice(0, 2),
          { id: "T-4", summary: "架空のタスク4", dropped: false },
        ],
      }
      const { intake, saved } = intakeOf(day)
      const verdict = await intake.submit({
        ...base,
        abilities: [
          { taskId: "T-1", text: "あ".repeat(40) },
          { taskId: "T-2", text: "架空その2" },
          { taskId: "T-4", text: "架空その3" },
        ],
      })
      expect(verdict.kind).toBe("accepted")
      expect(saved).toEqual([
        expect.objectContaining({
          abilities: [
            { taskId: "T-1", text: "あ".repeat(40), summary: "架空のタスク1" },
            { taskId: "T-2", text: "架空その2", summary: "架空のタスク2" },
            { taskId: "T-4", text: "架空その3", summary: "架空のタスク4" },
          ],
        }),
      ])
    })

    it.each([
      ["0件", []],
      [
        "4件",
        [
          { taskId: "T-1", text: "あ" },
          { taskId: "T-2", text: "い" },
          { taskId: "T-1", text: "う" },
          { taskId: "T-2", text: "え" },
        ],
      ],
      ["text が空", [{ taskId: "T-1", text: " " }]],
      ["text が41字", [{ taskId: "T-1", text: "あ".repeat(41) }]],
      ["無い ID", [{ taskId: "T-99", text: "架空" }]],
      [
        "重複した ID",
        [
          { taskId: "T-1", text: "架空その1" },
          { taskId: "T-1", text: "架空その2" },
        ],
      ],
      ["取り下げたタスク", [{ taskId: "T-3", text: "架空" }]],
    ])("%s は断り、選べる ID から取り下げを除いて返す", async (_label, abilities) => {
      const { intake, saved } = intakeOf()
      const verdict = await intake.submit({ ...base, abilities })
      expect(verdict.kind).toBe("rejected")
      expect(saved).toEqual([])
      if (verdict.kind === "rejected" && _label.includes("ID")) {
        expect(verdict.text).toContain("T-1、T-2")
        expect(verdict.text).not.toContain("T-3")
      }
    })

    it("終えたタスクがすべて取り下げの日は0件を受け付ける", async () => {
      const { intake, saved } = intakeOf(ALL_DROPPED_DAY)
      const verdict = await intake.submit({
        ...base,
        abilities: [],
        bookmark: { taskId: "T-9", reason: "架空の理由" },
      })
      expect(verdict.kind).toBe("accepted")
      expect(saved).toEqual([expect.objectContaining({ abilities: [] })])
    })
  })

  it("同じ問い合わせで2回目は断られる（1回目は変わらず受け付けたまま）", async () => {
    const { intake, events } = intakeOf()

    const first = await intake.submit({
      body: "架空の本文1。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })
    const second = await intake.submit({
      body: "架空の本文2。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    expect(first.kind).toBe("accepted")
    expect(second.kind).toBe("rejected")
    expect(events).toEqual([{ kind: "diary-written", date: "2026-09-23" }])
  })

  it("問い合わせごとに窓口を作り直せば、別の窓口として受け付けられる", async () => {
    const first = intakeOf()
    await first.intake.submit({
      body: "架空の本文1。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    const second = intakeOf()
    const verdict = await second.intake.submit({
      body: "架空の本文2。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    expect(verdict.kind).toBe("accepted")
  })

  it("body が空なら断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "   ",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    expect(verdict).toEqual({ kind: "rejected", text: expect.stringContaining("body") })
  })

  it("body が長すぎれば断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "あ".repeat(601),
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    })

    expect(verdict.kind).toBe("rejected")
  })

  it("終えたタスクがある日に bookmark が無ければ断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "架空の本文。",
      expression: "default",
      bookmark: undefined,
    })

    expect(verdict.kind).toBe("rejected")
  })

  it("終えたタスクが無い日は bookmark を省いてよい", async () => {
    const { intake, events } = intakeOf(NO_TASK_DAY)

    const verdict = await intake.submit({
      abilities: [],
      body: "架空の本文。",
      expression: "default",
      bookmark: undefined,
    })

    expect(verdict).toEqual({ kind: "accepted" })
    expect(events).toEqual([{ kind: "diary-written", date: "2026-09-24" }])
  })

  it("bookmark.taskId がその日の終えたタスクに無ければ断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "架空の本文。",
      expression: "default",
      bookmark: { taskId: "T-99", reason: "架空の理由" },
    })

    expect(verdict).toEqual({ kind: "rejected", text: expect.stringContaining("taskId") })
  })

  it("bookmark.reason が空なら断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "架空の本文。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "  " },
    })

    expect(verdict.kind).toBe("rejected")
  })

  it("bookmark.reason が長すぎれば断る", async () => {
    const { intake } = intakeOf()

    const verdict = await intake.submit({
      body: "架空の本文。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "あ".repeat(121) },
    })

    expect(verdict.kind).toBe("rejected")
  })

  it("保存に失敗したら断り、次の呼び出しは受け付けられる（同じ枠を消費しない）", async () => {
    const events: SessionEvent[] = []
    let succeed = false
    const intake = createDiaryIntake(
      DAY,
      WRITER,
      () => 1_700_000_000_000,
      async () => succeed,
      (event) => events.push(event),
    )
    const submission = {
      dayName: "架空の日",
      abilities: DEFAULT_ABILITIES,
      body: "架空の本文。",
      expression: "default",
      bookmark: { taskId: "T-1", reason: "架空の理由" },
    } as const

    const failed = await intake.submit(submission)
    succeed = true
    const retried = await intake.submit(submission)

    expect(failed.kind).toBe("rejected")
    expect(retried.kind).toBe("accepted")
    expect(events).toEqual([{ kind: "diary-written", date: "2026-09-23" }])
  })
})

describe("diaryArgumentHasBookmarkKey", () => {
  it("bookmark が無い断片は false", () => {
    expect(diaryArgumentHasBookmarkKey('{"body":"架空の本文","expression":"proud"')).toBe(false)
  })

  it("値としての「bookmark」（鍵ではない）は拾わない", () => {
    expect(diaryArgumentHasBookmarkKey('{"body":"bookmark"')).toBe(false)
  })

  it("名前と欄を先に書いた並びでも、bookmark の前で切れば false・鍵が現れたら true", () => {
    const head =
      '{"dayName":"架空の日","abilities":[{"taskId":"T-1","text":"架空"}],"body":"架空","expression":"proud",'
    expect(diaryArgumentHasBookmarkKey(head)).toBe(false)
    expect(diaryArgumentHasBookmarkKey(`${head}"bookmark":`)).toBe(true)
  })

  it("最上位の鍵 bookmark が現れたら true（値がまだ閉じていなくても）", () => {
    expect(diaryArgumentHasBookmarkKey('{"body":"架空","bookmark":{"taskId":"T-1"')).toBe(true)
  })

  it("鍵と `:` の間に空白があっても拾う", () => {
    expect(diaryArgumentHasBookmarkKey('{"bookmark" : {')).toBe(true)
  })

  it("入れ子の中の bookmark（最上位ではない）は拾わない", () => {
    expect(diaryArgumentHasBookmarkKey('{"body":{"bookmark":1}}')).toBe(false)
  })

  it("断片の切れ目をまたいでも、累積した文字列を渡し直せば拾える", () => {
    const fragments = ['{"bo', 'dy":"架空","book', 'mark":{"taskId"']
    let buffer = ""
    let found = false
    for (const fragment of fragments) {
      buffer += fragment
      found = diaryArgumentHasBookmarkKey(buffer)
    }
    expect(found).toBe(true)
  })
})
