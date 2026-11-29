import { describe, expect, it } from "vitest"

import {
  canSaveDiaryReply,
  diaryReplyCountLabel,
  diaryReplyNoteOf,
} from "../../../../../../src/browser/components/page/achievement/domain/diary-reply.ts"

describe("diaryReplyCountLabel", () => {
  it("コードポイントで数える", () => {
    expect(diaryReplyCountLabel("架空😀")).toBe("3 / 140")
  })
})

describe("canSaveDiaryReply", () => {
  it.each<[string, string, boolean, boolean]>([
    ["文がある", "架空のひとこと", false, true],
    ["上限を超える", "あ".repeat(141), true, false],
    ["改行を含む", "架空の\nひとこと", true, false],
    ["空でひとことが無い", "", false, false],
    ["空でひとことがある（消す）", "", true, true],
  ])("%s", (_label, draft, hasReply, expected) => {
    expect(canSaveDiaryReply(draft, hasReply)).toBe(expected)
  })
})

describe("diaryReplyNoteOf", () => {
  it("書いた日時を「月日 時刻」で出す", () => {
    expect(
      diaryReplyNoteOf({ writtenAt: "2026-11-07T08:05:00+09:00", body: "架空のひとこと" }),
    ).toEqual({ body: "架空のひとこと", timeLabel: "11月7日 08:05" })
  })

  it("日時が読めなければ時刻を持たない", () => {
    expect(diaryReplyNoteOf({ writtenAt: "架空", body: "架空のひとこと" })).toEqual({
      body: "架空のひとこと",
    })
  })
})
