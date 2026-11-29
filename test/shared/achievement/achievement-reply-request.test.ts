import { describe, expect, it } from "vitest"

import { achievementReflectionRequestText } from "../../../src/shared/achievement/achievement.ts"
import { dateKey } from "../../fixture/date-key.ts"

// 日付・タスク・ひとことはすべて手で書いた架空のもの。

const BASE = {
  date: dateKey("2026-09-23"),
  today: dateKey("2026-09-24"),
  materialTasks: [
    {
      id: "T-1",
      summary: "架空のタスク1",
      closedAtEpochMilliseconds: 0,
      closedAtLabel: "09:00",
      dropped: false,
      fromDraft: false,
    },
  ],
  graduations: [],
  milestones: [],
  sameDayParagraphs: [],
  recentDiaryParagraph: "架空の前の日の最後の段落",
}

const REPLY_HEADING = "利用者がその日記に返したひとこと"

describe("achievementReflectionRequestText のひとこと", () => {
  it("ひとこと有りなら、見出しと本文が直近の日記の段落のあと、diary ツールの頼みの前に入る", () => {
    const text = achievementReflectionRequestText({
      ...BASE,
      recentDiaryReply: "架空のひとこと本文",
    })

    const paragraphAt = text.indexOf("架空の前の日の最後の段落")
    const headingAt = text.indexOf(REPLY_HEADING)
    const bodyAt = text.indexOf("架空のひとこと本文")
    const toolAt = text.indexOf("日記は diary ツールで1回書いて")
    expect(text).toContain(
      "利用者が書いた文。日記のどこかで一度、受け止めて触れる。ここに無いことを利用者が言った・したことにしない",
    )
    expect(paragraphAt).toBeLessThan(headingAt)
    expect(headingAt).toBeLessThan(bodyAt)
    expect(bodyAt).toBeLessThan(toolAt)
  })

  it("ひとこと無しなら、見出しが出ない", () => {
    expect(achievementReflectionRequestText(BASE)).not.toContain(REPLY_HEADING)
  })

  it("140字のひとことを切らずに全文載せる", () => {
    const reply = "あ".repeat(140)

    const text = achievementReflectionRequestText({ ...BASE, recentDiaryReply: reply })

    expect(text).toContain(reply)
  })
})
