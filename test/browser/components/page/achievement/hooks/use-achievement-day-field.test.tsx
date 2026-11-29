import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useAchievement } from "../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"
import type { DailyAchievement } from "../../../../../../src/shared/achievement/achievement.ts"
import type { DailyDiaryStatus, Diary } from "../../../../../../src/shared/diary/diary.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../rpc-fetch-stub.ts"
import { putSession } from "../../../../session-store.ts"

/** 日記の区画の、名前・できるようになったこと・数の1行と、吹き出しの段落の畳み方だけを測る。日記は架空。 */

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  window.location.hash = ""
  fetchStub?.restore()
  fetchStub = undefined
})

const PLAIN_DIARY: Diary = {
  version: 1,
  date: dateKey("2026-09-24"),
  paragraphs: [
    {
      writtenAt: "2026-09-24T21:40:00+09:00",
      body: "架空の前の段落。",
      expression: "proud",
      writer: { pack: characterPackName("fixture-pack"), name: "架空の名前" },
    },
    {
      writtenAt: "2026-09-24T22:10:00+09:00",
      body: "架空の段落1。\n\n架空の段落2。",
      expression: "proud",
      writer: { pack: characterPackName("fixture-pack"), name: "架空の名前" },
    },
  ],
  bookmark: { kind: "placed", taskId: "架空-1", summary: "架空の題1", reason: "架空の理由" },
}

const FIELD_DIARY: Diary = {
  ...PLAIN_DIARY,
  dayName: "架空の日",
  abilities: [{ taskId: "架空-1", text: "架空のできること", summary: "架空の題1" }],
}

function dayWith(diary: DailyDiaryStatus): DailyAchievement {
  return {
    kind: "known",
    date: dateKey("2026-09-24"),
    today: dateKey("2026-09-24"),
    doneTasks: [
      { id: "架空-1", summary: "架空の題1" },
      { id: "架空-2", summary: "架空の題2" },
    ],
    graduations: [],
    milestones: [],
    diary,
  }
}

async function diarySectionOf(day: DailyAchievement): Promise<unknown> {
  fetchStub = stubRpcFetch(() => rpcOutput(day))
  putSession(INITIAL_SESSION_STATE, () => {})
  const { result } = renderHook(() => useAchievement(), {
    wrapper: queryClientWrapper(createTestQueryClient()),
  })
  await waitFor(() => {
    expect(result.current.view.kind).toBe("ready")
  })
  return result.current.diarySection
}

describe("useAchievement（この日の名前とできるようになったこと）", () => {
  it("欄のある日記は名前と行を畳み、数は出さない。しおりの行は理由を持ち、溶かした印が立つ", async () => {
    expect(await diarySectionOf(dayWith({ kind: "written", diary: FIELD_DIARY }))).toMatchObject({
      dayFields: {
        kind: "fields",
        name: "架空の日",
        abilities: [
          {
            taskId: "架空-1",
            text: "架空のできること",
            bookmark: { kind: "placed", reason: "架空の理由" },
          },
        ],
        bookmarkMelted: true,
      },
    })
  })

  it("欄の無い日記は「この日に終えたタスク n 件」の1行", async () => {
    expect(await diarySectionOf(dayWith({ kind: "written", diary: PLAIN_DIARY }))).toMatchObject({
      dayFields: { kind: "count", label: "この日に終えたタスク 2 件" },
    })
  })

  it("日記の無い日と読めない日も数の1行", async () => {
    expect(await diarySectionOf(dayWith({ kind: "none" }))).toMatchObject({
      dayFields: { kind: "count", label: "この日に終えたタスク 2 件" },
    })
    cleanup()
    fetchStub?.restore()
    expect(await diarySectionOf(dayWith({ kind: "unreadable" }))).toMatchObject({
      dayFields: { kind: "count", label: "この日に終えたタスク 2 件" },
    })
  })

  it("吹き出しは、いちばん新しい書き足しの本文を空行で段落に分ける", async () => {
    expect(await diarySectionOf(dayWith({ kind: "written", diary: FIELD_DIARY }))).toMatchObject({
      bubble: { kind: "written", paragraphs: ["架空の段落1。", "架空の段落2。"] },
    })
  })
})
