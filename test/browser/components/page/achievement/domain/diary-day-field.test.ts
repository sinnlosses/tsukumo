import { describe, expect, it } from "vitest"

import {
  diaryDayFieldOf,
  doneTaskCountLine,
  paragraphsOfBody,
} from "../../../../../../src/browser/components/page/achievement/domain/diary-day-field.ts"
import type { Diary, DiaryAbility } from "../../../../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"

const ABILITIES: readonly DiaryAbility[] = [
  { taskId: "架空-1", text: "架空のできること1", summary: "架空の題1" },
  { taskId: "架空-2", text: "架空のできること2", summary: "架空の題2" },
  { taskId: "架空-3", text: "架空のできること3", summary: "架空の題3" },
]

const PLAIN_DIARY: Diary = {
  version: 1,
  date: dateKey("2026-09-24"),
  paragraphs: [
    {
      writtenAt: "2026-09-24T21:40:00+09:00",
      body: "架空の本文。",
      expression: "proud",
      writer: { pack: characterPackName("fixture"), name: "架空の名前" },
    },
  ],
  bookmark: { kind: "placed", taskId: "架空-2", summary: "架空の題2", reason: "架空の理由" },
}

const FIELD_DIARY: Diary = { ...PLAIN_DIARY, dayName: "架空の日", abilities: ABILITIES }

describe("diaryDayFieldOf", () => {
  it("日記が無い日は欄なし", () => {
    expect(diaryDayFieldOf(undefined)).toEqual({ kind: "none" })
  })

  it("名前の無い日記（欄を足す前のもの）は欄なし", () => {
    expect(diaryDayFieldOf(PLAIN_DIARY)).toEqual({ kind: "none" })
  })

  it("しおりのタスクが行に入る日は、その行だけにしおりの理由を付け、しおりを溶かす", () => {
    expect(diaryDayFieldOf(FIELD_DIARY)).toEqual({
      kind: "fields",
      name: "架空の日",
      abilities: [
        { ...ABILITIES[0], bookmark: { kind: "none" } },
        { ...ABILITIES[1], bookmark: { kind: "placed", reason: "架空の理由" } },
        { ...ABILITIES[2], bookmark: { kind: "none" } },
      ],
      bookmarkMelted: true,
    })
  })

  it("しおりのタスクが行に入らない日は、どの行にも理由を付けず溶かさない", () => {
    const field = diaryDayFieldOf({
      ...FIELD_DIARY,
      bookmark: { kind: "placed", taskId: "架空-9", summary: "架空の題9", reason: "架空の理由" },
    })
    expect(field).toMatchObject({ kind: "fields", bookmarkMelted: false })
    expect(
      field.kind === "fields" ? field.abilities.map((ability) => ability.bookmark.kind) : [],
    ).toEqual(["none", "none", "none"])
  })

  it("しおりの無い日記は溶かさない", () => {
    expect(diaryDayFieldOf({ ...FIELD_DIARY, bookmark: { kind: "none" } })).toMatchObject({
      bookmarkMelted: false,
    })
  })

  it("できるようになったことが空の日（名前だけ）は、行なしで溶かさない", () => {
    expect(diaryDayFieldOf({ ...FIELD_DIARY, abilities: [] })).toEqual({
      kind: "fields",
      name: "架空の日",
      abilities: [],
      bookmarkMelted: false,
    })
    expect(diaryDayFieldOf({ ...PLAIN_DIARY, dayName: "架空の日" })).toMatchObject({
      abilities: [],
    })
  })

  it("入力の行は欠けず、並びのまま出る", () => {
    for (const abilities of [ABILITIES, ABILITIES.slice(0, 2), ABILITIES.slice(1)]) {
      const field = diaryDayFieldOf({ ...FIELD_DIARY, abilities })
      expect(
        field.kind === "fields" ? field.abilities.map((ability) => ability.taskId) : [],
      ).toEqual(abilities.map((ability) => ability.taskId))
    }
  })
})

describe("doneTaskCountLine", () => {
  it("数を「この日に終えたタスク n 件」の1行にする", () => {
    expect(doneTaskCountLine("3")).toBe("この日に終えたタスク 3 件")
  })
})

describe("paragraphsOfBody", () => {
  it("空行の無い本文は1段落（段落の中の改行は残す）", () => {
    expect(paragraphsOfBody("架空の一行目。\n架空の二行目。")).toEqual([
      "架空の一行目。\n架空の二行目。",
    ])
  })

  it("空行1つで2段落に分ける", () => {
    expect(paragraphsOfBody("架空の段落1。\n\n架空の段落2。")).toEqual([
      "架空の段落1。",
      "架空の段落2。",
    ])
  })

  it("続く空行・空白だけの行・CRLF も1つの区切り", () => {
    expect(paragraphsOfBody("架空の段落1。\r\n \r\n　\n\n架空の段落2。")).toEqual([
      "架空の段落1。",
      "架空の段落2。",
    ])
  })

  it("先頭と末尾の空行は段落を作らない", () => {
    expect(paragraphsOfBody("\n\n架空の段落1。\n\n架空の段落2。\n\n")).toEqual([
      "架空の段落1。",
      "架空の段落2。",
    ])
  })
})
