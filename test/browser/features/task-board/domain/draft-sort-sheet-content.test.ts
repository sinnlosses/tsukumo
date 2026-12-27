import { describe, expect, it } from "vitest"

import { draftSortCardsOf } from "../../../../../src/browser/features/task-board/domain/draft-sort-sheet-content.ts"
import { EMPTY_DRAFT_SORT } from "../../../../../src/browser/features/task-board/domain/draft-sort.ts"
import { fakeTaskItem } from "../../../../fixture/session-state.ts"

// タイムゾーンは架空の固定値で渡す。
const TIME_ZONE = "Asia/Tokyo"

function epochOf(local: string): number {
  return Temporal.ZonedDateTime.from(`${local}[${TIME_ZONE}]`).epochMilliseconds
}

function registeredOf(createdAt: string, openedAt: string, timeZone: string = TIME_ZONE) {
  const draft = fakeTaskItem("X-001", {
    status: "draft",
    createdAtEpochMilliseconds: epochOf(createdAt),
  })
  return draftSortCardsOf([draft], EMPTY_DRAFT_SORT, epochOf(openedAt), timeZone)[0]?.registered
}

describe("draftSortCardsOf の登録からの経過", () => {
  it.each([
    ["同じ暦日", "2026-12-26T00:00", "2026-12-26T23:59", "今日"],
    ["前の暦日", "2026-12-25T09:00", "2026-12-26T09:00", "昨日"],
    ["前の暦日で 20 分しか経っていない", "2026-12-25T23:50", "2026-12-26T00:10", "昨日"],
    ["10日前", "2026-12-16T12:00", "2026-12-26T12:00", "10日前"],
    ["開いた後に届いた", "2026-12-27T00:05", "2026-12-26T23:55", "今日"],
  ])("%sは暦日の差の字にする", (_name, createdAt, openedAt, age) => {
    expect(registeredOf(createdAt, openedAt)?.age).toBe(age)
  })

  it("登録の日時を title と dateTime に持つ", () => {
    expect(registeredOf("2026-12-26T14:32", "2026-12-27T09:00")).toEqual({
      age: "昨日",
      title: "12/26 14:32 に登録",
      dateTime: "2026-12-26T14:32+09:00",
    })
  })

  it("同じ瞬間でも、タイムゾーンが違えば暦日の差が変わる", () => {
    // 東京では前の暦日、UTC では同じ暦日。
    const createdAt = "2026-12-25T23:00"
    const openedAt = "2026-12-26T01:00"

    expect(registeredOf(createdAt, openedAt)?.age).toBe("昨日")
    expect(registeredOf(createdAt, openedAt, "UTC")?.age).toBe("今日")
  })
})

describe("draftSortCardsOf の受付から来た印", () => {
  it.each([
    [true, true],
    [undefined, false],
  ])("一覧の fromIntake が %s なら札は %s", (fromIntake, expected) => {
    const draft = fakeTaskItem("X-001", {
      status: "draft",
      ...(fromIntake === undefined ? {} : { fromIntake }),
    })

    expect(draftSortCardsOf([draft], EMPTY_DRAFT_SORT, 0, TIME_ZONE)[0]?.fromIntake).toBe(expected)
  })
})
