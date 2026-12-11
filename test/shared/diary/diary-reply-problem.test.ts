import { describe, expect, it } from "vitest"

import {
  DIARY_REPLY_MAX_LENGTH,
  DIARY_VERSION,
  diaryReplyProblemOf,
  readStoredDiary,
  type Diary,
} from "../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../fixture/character.ts"
import { dateKey } from "../../fixture/date-key.ts"

const DIARY_WITHOUT_REPLY = {
  version: DIARY_VERSION,
  date: dateKey("2026-09-23"),
  paragraphs: [
    {
      writtenAt: "2026-09-23T21:00:00+09:00",
      body: "架空の本文。",
      expression: "proud",
      writer: { pack: characterPackName("tsukumo"), name: "つくも" },
    },
  ],
  bookmark: { kind: "none" },
} satisfies Diary

describe("diaryReplyProblemOf", () => {
  it("上限ちょうどの字数は受け付け、1字超えると too-long", () => {
    expect(diaryReplyProblemOf("あ".repeat(DIARY_REPLY_MAX_LENGTH))).toEqual({ kind: "ok" })
    expect(diaryReplyProblemOf("あ".repeat(DIARY_REPLY_MAX_LENGTH + 1))).toEqual({
      kind: "rejected",
      reason: "too-long",
    })
  })

  it("コードポイント2つぶんの文字も1字と数える", () => {
    expect(diaryReplyProblemOf("😀".repeat(DIARY_REPLY_MAX_LENGTH))).toEqual({ kind: "ok" })
  })

  it.each(["架空の\nひとこと", "架空の\rひとこと"])("改行を含む文は has-line-break", (body) => {
    expect(diaryReplyProblemOf(body)).toEqual({ kind: "rejected", reason: "has-line-break" })
  })

  it("空の文は受け付ける", () => {
    expect(diaryReplyProblemOf("")).toEqual({ kind: "ok" })
  })
})

describe("readStoredDiary とひとこと", () => {
  it("ひとことの欄の無い既存の形を読める", () => {
    expect(readStoredDiary(DIARY_WITHOUT_REPLY)?.diary).toEqual(DIARY_WITHOUT_REPLY)
  })

  it("ひとこと入りの形を読める", () => {
    const replied = {
      ...DIARY_WITHOUT_REPLY,
      reply: { writtenAt: "2026-09-23T22:00:00+09:00", body: "架空のひとこと" },
    } satisfies Diary
    expect(readStoredDiary(replied)?.diary).toEqual(replied)
  })
})
