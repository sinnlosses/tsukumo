import { describe, expect, it } from "vitest"

import { renewedListOf } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/renewed-list.ts"
import { parseSessionId } from "../../../../../../../../src/shared/session/session-id.ts"
import type { FinishedConversation } from "../../../../../../../../src/shared/session/session-record.ts"

function finished(id: string, favor: string): FinishedConversation {
  const sessionId = parseSessionId(`${id}0000-0000-4000-8000-000000000001`)
  if (sessionId === undefined) {
    throw new Error("架空のセッションIDが通らない")
  }
  return { sessionId, task: { id: `GH-${id}`, name: `架空の題 ${id}` }, favor }
}

const SHORT_IDS = new Map<string, string>()

describe("renewedListOf", () => {
  it("終えた会話が無ければ何も出さない", () => {
    expect(renewedListOf([], SHORT_IDS)).toEqual({ kind: "none" })
  })

  it("お願いのある行と無い会話に分け、どちらも古い順を保つ", () => {
    const list = renewedListOf(
      [finished("a1", "確かめてほしい"), finished("b2", ""), finished("c3", "決めてほしい")],
      SHORT_IDS,
    )
    expect(list).toMatchObject({ kind: "listed", total: 3 })
    expect(list.kind === "listed" && list.withFavor.map((row) => row.taskId)).toEqual([
      "GH-a1",
      "GH-c3",
    ])
    expect(list.kind === "listed" && list.quiet.map((row) => row.taskId)).toEqual(["GH-b2"])
  })

  it("お願いが1件も無ければ、畳んだ1行だけにする（空白だけのお願いは無いものとして数える）", () => {
    const list = renewedListOf([finished("a1", ""), finished("b2", " \n")], SHORT_IDS)
    expect(list).toMatchObject({ kind: "quiet", total: 2 })
  })
})
