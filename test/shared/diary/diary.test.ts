import { describe, expect, it } from "vitest"

import {
  applyDiaryEvent,
  DIARY_VERSION,
  readStoredDiary,
  type Diary,
  type DiaryWriting,
} from "../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../fixture/character.ts"
import { dateKey } from "../../fixture/date-key.ts"

const FIXTURE_DIARY = {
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
  bookmark: {
    kind: "placed",
    taskId: "T-1",
    summary: "架空のタスク",
    reason: "架空の理由",
  },
} satisfies Diary

describe("readStoredDiary", () => {
  const diaryOf = (value: unknown) => readStoredDiary(value)?.diary

  it("正しい形はそのまま読み、知らない欄は無い", () => {
    expect(readStoredDiary(FIXTURE_DIARY)).toEqual({ diary: FIXTURE_DIARY, unknownFields: {} })
  })

  it("最上位の知らない欄は日記から外し、別に持つ", () => {
    expect(readStoredDiary({ ...FIXTURE_DIARY, mood: "架空の気分", tags: ["架空"] })).toEqual({
      diary: FIXTURE_DIARY,
      unknownFields: { mood: "架空の気分", tags: ["架空"] },
    })
  })

  it("書き手のパックが名前として通らない段落は、pack の欄を落として読む", () => {
    const [paragraph] = FIXTURE_DIARY.paragraphs
    const stored = {
      ...FIXTURE_DIARY,
      paragraphs: [{ ...paragraph, writer: { pack: "架空 パック", name: "つくも" } }],
    }

    const read = diaryOf(stored)

    expect(read?.paragraphs[0]?.writer.name).toBe("つくも")
    expect(read?.paragraphs[0]?.writer.pack).toBeUndefined()
  })

  it("しおりが無い形もそのまま読む", () => {
    const diary = { ...FIXTURE_DIARY, bookmark: { kind: "none" } } satisfies Diary
    expect(diaryOf(diary)).toEqual(diary)
  })

  it("この日の名前とできるようになったことが付いた形を読む。欄の形が崩れていれば undefined", () => {
    const withFields = {
      ...FIXTURE_DIARY,
      dayName: "架空の日",
      abilities: [{ taskId: "T-1", text: "架空のこと", summary: "架空のタスク" }],
    } satisfies Diary
    expect(diaryOf(withFields)).toEqual(withFields)
    expect(diaryOf({ ...withFields, dayName: 1 })).toBeUndefined()
    expect(diaryOf({ ...withFields, abilities: [{ taskId: "T-1" }] })).toBeUndefined()
  })

  it("版が違う・段落が0件・形が崩れていれば undefined", () => {
    expect(diaryOf({ ...FIXTURE_DIARY, version: 2 })).toBeUndefined()
    expect(diaryOf({ ...FIXTURE_DIARY, paragraphs: [] })).toBeUndefined()
    expect(diaryOf({ kind: "びっくり" })).toBeUndefined()
    expect(diaryOf("日記ではない")).toBeUndefined()
    expect(diaryOf(undefined)).toBeUndefined()
  })
})

describe("applyDiaryEvent", () => {
  const IDLE: DiaryWriting = { kind: "idle" }
  const requested = applyDiaryEvent(
    IDLE,
    { kind: "diary-requested", date: dateKey("2026-09-23") },
    100,
  )

  it("diary-requested で writing になり、フェーズは read", () => {
    expect(requested).toEqual({
      kind: "writing",
      date: "2026-09-23",
      startedAt: 100,
      stage: "read",
    })
  })

  it("diary-drafting でフェーズが write に進む", () => {
    expect(applyDiaryEvent(requested, { kind: "diary-drafting", toolUseId: "t1" }, 200)).toEqual({
      kind: "writing",
      date: "2026-09-23",
      startedAt: 100,
      stage: "write",
    })
  })

  it("diary-stage でフェーズが pick に進む", () => {
    expect(applyDiaryEvent(requested, { kind: "diary-stage", stage: "pick" }, 300)).toEqual({
      kind: "writing",
      date: "2026-09-23",
      startedAt: 100,
      stage: "pick",
    })
  })

  it("前のフェーズへの diary-stage はフェーズを戻さない", () => {
    const picked = applyDiaryEvent(requested, { kind: "diary-stage", stage: "pick" }, 300)

    expect(applyDiaryEvent(picked, { kind: "diary-stage", stage: "read" }, 400)).toEqual(picked)
  })

  it("writing でなければ diary-drafting / diary-stage は姿を変えない", () => {
    expect(applyDiaryEvent(IDLE, { kind: "diary-drafting", toolUseId: "t1" }, 100)).toEqual(IDLE)
    expect(applyDiaryEvent(IDLE, { kind: "diary-stage", stage: "pick" }, 100)).toEqual(IDLE)
  })

  it("diary-written で written になる", () => {
    expect(
      applyDiaryEvent(requested, { kind: "diary-written", date: dateKey("2026-09-23") }, 400),
    ).toEqual({
      kind: "written",
      date: "2026-09-23",
      writtenAt: 400,
    })
  })

  it("diary-failed で failed になる", () => {
    expect(
      applyDiaryEvent(requested, { kind: "diary-failed", date: dateKey("2026-09-23") }, 500),
    ).toEqual({
      kind: "failed",
      date: "2026-09-23",
    })
  })
})
