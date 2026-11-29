import { createRouterClient, ORPCError } from "@orpc/server"
import { isPlainObject } from "remeda"
import { describe, expect, it } from "vitest"

import {
  achievementProcedure,
  type AchievementProcedurePorts,
} from "../../../../src/server/achievement/adapter/achievement-procedure.ts"
import { DIARY_REPLY_MAX_LENGTH, type DiaryReplyWrite } from "../../../../src/shared/diary/diary.ts"
import { dateKey } from "../../../fixture/date-key.ts"

// ひとことはすべて架空の文（実物を使わない）。

const DAY = dateKey("2026-09-23")

function setUp(write: DiaryReplyWrite) {
  const written: Parameters<AchievementProcedurePorts["writeDiaryReply"]>[0][] = []
  const client = createRouterClient(
    achievementProcedure({
      readAchievementDay: () => Promise.resolve({ kind: "unavailable" }),
      readAchievementCalendar: () => Promise.resolve({ kind: "unavailable" }),
      readDiaryIndex: () => Promise.resolve([]),
      writeDiaryReply: (input) => {
        written.push(input)
        return Promise.resolve(write)
      },
    }),
  )
  return { client, written }
}

async function rejectionOf(pending: Promise<unknown>): Promise<unknown> {
  try {
    await pending
  } catch (error) {
    if (
      error instanceof ORPCError &&
      error.code === "REPLY_REJECTED" &&
      isPlainObject(error.data)
    ) {
      return error.data["reason"]
    }
    throw error
  }
  return "受け付けた"
}

describe("achievement.reply", () => {
  it("受け付けたら void を返し、日付と文をそのままポートへ渡す", async () => {
    const { client, written } = setUp("saved")

    expect(await client.reply({ date: DAY, body: "架空のひとこと" })).toBeUndefined()
    expect(written).toEqual([{ date: DAY, body: "架空のひとこと" }])
  })

  it("空の文もポートへそのまま渡す", async () => {
    const { client, written } = setUp("saved")

    await client.reply({ date: DAY, body: "" })
    expect(written).toEqual([{ date: DAY, body: "" }])
  })

  it.each([
    ["too-long", "あ".repeat(DIARY_REPLY_MAX_LENGTH + 1)],
    ["has-line-break", "架空の\nひとこと"],
    ["has-line-break", "架空の\rひとこと"],
  ])("文の判定で %s を返し、ポートを呼ばない", async (reason, body) => {
    const { client, written } = setUp("saved")

    expect(await rejectionOf(client.reply({ date: DAY, body }))).toBe(reason)
    expect(written).toEqual([])
  })

  it.each([
    ["no-diary", "no-diary"],
    ["unreadable", "unreadable"],
    ["failed", "unsaved"],
  ] as const)("保存の結果 %s は理由 %s で拒む", async (write, reason) => {
    const { client } = setUp(write)

    expect(await rejectionOf(client.reply({ date: DAY, body: "架空のひとこと" }))).toBe(reason)
  })
})
