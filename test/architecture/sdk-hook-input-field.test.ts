import type { UserPromptSubmitHookInput } from "@anthropic-ai/claude-agent-sdk"
import { describe, expectTypeOf, it } from "vitest"

// 委譲先の返却は `UserPromptSubmit` の入力の頭（`HANDBACK_PROMPT_HEADS`）で見分けていて、入力の欄は見ていない。
// ここの型検査が落ちたら、返却を見分けうる欄が変わった。`handbackNoteHooks` の見分け（`HANDBACK_PROMPT_HEADS` の頭の一致）を見直す。
type KnownSource = "user" | "sdk" | "system" | "loop_wakeup" | "schedule_wakeup" | "poll_event"

describe("同梱の Agent SDK の UserPromptSubmitHookInput", () => {
  it("origin の欄を持たない", () => {
    expectTypeOf<UserPromptSubmitHookInput>().not.toHaveProperty("origin")
  })

  it("source の値が既知の6つだけである", () => {
    expectTypeOf<UserPromptSubmitHookInput["source"]>().toEqualTypeOf<KnownSource | undefined>()
  })
})
