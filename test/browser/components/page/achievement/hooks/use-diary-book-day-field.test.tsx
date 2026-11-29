import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  useDiaryBook,
  type DiaryBookModel,
  type DiaryBookPage,
} from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-book.ts"
import type { DailyAchievement } from "../../../../../../src/shared/achievement/achievement.ts"
import type { DailyDiaryStatus, Diary } from "../../../../../../src/shared/diary/diary.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../rpc-fetch-stub.ts"
import { putSession } from "../../../../session-store.ts"

/** 見開きの左ページの欄（名前・できるようになったこと・しおりを溶かす・ほかに終えたこと）と、右ページの空行の段落だけを測る。日記は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

const DATE = dateKey("2026-09-16")

const PLAIN_DIARY: Diary = {
  version: 1,
  date: DATE,
  paragraphs: [
    {
      writtenAt: "2026-09-16T21:40:00+09:00",
      body: "架空の段落1。\n\n架空の段落2。",
      expression: "proud",
      writer: { pack: characterPackName("fixture"), name: "架空の名前" },
    },
    {
      writtenAt: "2026-09-16T22:10:00+09:00",
      body: "架空の書き足し1。\n\n架空の書き足し2。",
      expression: "proud",
      writer: { pack: characterPackName("fixture"), name: "架空の名前" },
    },
  ],
  bookmark: { kind: "placed", taskId: "架空-1", summary: "架空の題1", reason: "架空の理由" },
}

const FIELD_DIARY: Diary = {
  ...PLAIN_DIARY,
  dayName: "架空の日",
  abilities: [
    { taskId: "架空-1", text: "架空のできること1", summary: "架空の題1" },
    { taskId: "架空-2", text: "架空のできること2", summary: "架空の題2" },
  ],
}

const DONE_TASKS = ["1", "2", "3", "4", "5", "6", "7"].map((n) => ({
  id: `架空-${n}`,
  summary: `架空の題${n}`,
}))

function dayWith(diary: DailyDiaryStatus): DailyAchievement {
  return {
    kind: "known",
    date: DATE,
    today: dateKey("2026-09-24"),
    doneTasks: DONE_TASKS,
    graduations: [],
    milestones: [],
    diary,
  }
}

async function openBook(
  day: DailyAchievement,
  taskId?: string,
): Promise<{ readonly current: DiaryBookModel }> {
  fetchStub = stubRpcFetch((call) =>
    rpcOutput(call.procedure === "achievement/diaryIndex" ? [] : day),
  )
  putSession(INITIAL_SESSION_STATE, () => {})
  const { result } = renderHook(
    () =>
      useDiaryBook({
        calendar: { kind: "loading" },
        daySwitch: { kind: "known", date: DATE, today: dateKey("2026-09-24") },
        onDateSelected: () => {},
      }),
    { wrapper: queryClientWrapper(createTestQueryClient()) },
  )
  act(() => {
    result.current.onOpenFromDiarySection(taskId)
  })
  await waitFor(() => {
    expect(result.current.page.kind).toBe("ready")
  })
  return result
}

function readyPage(model: DiaryBookModel): Extract<DiaryBookPage, { readonly kind: "ready" }> {
  if (model.page.kind !== "ready") {
    throw new Error("見開きが開いていない")
  }
  return model.page
}

describe("useDiaryBook（この日の名前とできるようになったこと）", () => {
  it("欄のある日は名前と行を載せ、しおりが行に入ればリボンを外す。ほかに終えたことは行のタスクを除いた残り", async () => {
    const page = readyPage(
      (await openBook(dayWith({ kind: "written", diary: FIELD_DIARY }))).current,
    )

    expect(page.dayField).toMatchObject({
      kind: "fields",
      name: "架空の日",
      abilities: [
        { taskId: "架空-1", summary: "架空の題1", bookmark: { kind: "placed" } },
        { taskId: "架空-2", summary: "架空の題2", bookmark: { kind: "none" } },
      ],
      bookmarkMelted: true,
    })
    expect(page.bookmark).toEqual({ kind: "none" })
    expect(page.tasks.items.map((task) => task.id)).toEqual([
      "架空-3",
      "架空-4",
      "架空-5",
      "架空-6",
    ])
    expect(page.tasks.moreCount).toBe(1)
  })

  it("しおりが行に入らない日は、リボンを今のまま残す", async () => {
    const diary: Diary = {
      ...FIELD_DIARY,
      bookmark: { kind: "placed", taskId: "架空-5", summary: "架空の題5", reason: "架空の理由" },
    }
    const page = readyPage((await openBook(dayWith({ kind: "written", diary }))).current)

    expect(page.dayField).toMatchObject({ kind: "fields", bookmarkMelted: false })
    expect(page.bookmark).toMatchObject({ kind: "placed", taskId: "架空-5" })
  })

  it("名前だけでできるようになったことが空の日は、全件を残りに数える", async () => {
    const diary: Diary = { ...FIELD_DIARY, abilities: [] }
    const page = readyPage((await openBook(dayWith({ kind: "written", diary }))).current)

    expect(page.dayField).toMatchObject({ kind: "fields", abilities: [] })
    expect(page.bookmark).toMatchObject({ kind: "placed" })
    expect(page.tasks.items.length + page.tasks.moreCount).toBe(7)
  })

  it("欄の無い日記と白紙の日は、欄なしで「この日に終えたこと」とリボンは今のまま", async () => {
    const plain = readyPage(
      (await openBook(dayWith({ kind: "written", diary: PLAIN_DIARY }))).current,
    )
    expect(plain.dayField).toEqual({ kind: "none" })
    expect(plain.bookmark).toMatchObject({ kind: "placed", taskId: "架空-1" })
    expect(plain.tasks.items.map((task) => task.id)).toEqual([
      "架空-1",
      "架空-2",
      "架空-3",
      "架空-4",
    ])
    expect(plain.tasks.moreCount).toBe(3)
    cleanup()
    fetchStub?.restore()

    const blank = readyPage((await openBook(dayWith({ kind: "none" }))).current)
    expect(blank.dayField).toEqual({ kind: "none" })
    expect(blank.bookmark).toEqual({ kind: "pending" })
  })

  it("行の ID を渡して開くと focusedTaskId を載せ、渡さなければ載せない", async () => {
    const focused = readyPage(
      (await openBook(dayWith({ kind: "written", diary: FIELD_DIARY }), "架空-2")).current,
    )
    expect(focused.focusedTaskId).toBe("架空-2")
    cleanup()
    fetchStub?.restore()

    const plain = readyPage(
      (await openBook(dayWith({ kind: "written", diary: FIELD_DIARY }))).current,
    )
    expect(plain.focusedTaskId).toBeUndefined()
  })

  it("右ページは空行で段落を分け、時刻は書き足しの段落の頭にだけ付く", async () => {
    const page = readyPage(
      (await openBook(dayWith({ kind: "written", diary: FIELD_DIARY }))).current,
    )

    const paragraphs = page.right.kind === "written" ? page.right.paragraphs : []
    expect(paragraphs.map((paragraph) => [paragraph.body, paragraph.timeLabel])).toEqual([
      ["架空の段落1。", undefined],
      ["架空の段落2。", undefined],
      ["架空の書き足し1。", "〔22:10〕"],
      ["架空の書き足し2。", undefined],
    ])
  })
})
