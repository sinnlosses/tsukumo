import { describe, expect, it } from "vitest"

import { deliveredEvent } from "../../../../../src/server/session/core/event/delivered-tool-finished.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { MAX_TOOL_TEXT_LENGTH } from "../../../../../src/shared/session/session-record.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const TOOL_USE_ID = checkedToolUseId("toolu_1")

function toolFinished(content: string, isError: boolean): SessionEvent {
  return { kind: "tool-finished", toolUseId: TOOL_USE_ID, content, isError }
}

describe("deliveredEvent", () => {
  it("成功の本文は空にして返す", () => {
    expect(deliveredEvent(toolFinished("架".repeat(100_000), false))).toEqual(
      toolFinished("", false),
    )
  })

  it("失敗の本文は先頭の上限ぶんに切り、落とした字数を欄に入れる", () => {
    expect(deliveredEvent(toolFinished("空".repeat(20_000), true))).toEqual({
      ...toolFinished("空".repeat(MAX_TOOL_TEXT_LENGTH), true),
      omittedLength: 20_000 - MAX_TOOL_TEXT_LENGTH,
    })
  })

  it("tool-finished 以外は同じ参照で返す", () => {
    const event: SessionEvent = { kind: "background-tool-finished", toolUseId: TOOL_USE_ID }

    expect(deliveredEvent(event)).toBe(event)
  })
})
