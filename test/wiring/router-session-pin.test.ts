import { describe, expect, it } from "vitest"

import { FRAME_ERROR_REASON } from "../../src/shared/frame-error-reason.ts"
import type { SessionChoice } from "../../src/shared/session/session-choice.ts"
import { CHAT_MODE_EVENT, REQUEST_EVENT, startRouter } from "../fixture/command-router.ts"
import { CHARACTER_EVENT } from "../fixture/session-event.ts"
import { checkedSessionId } from "../fixture/session-id.ts"

const PINNED_CHOICES: readonly SessionChoice[] = [
  {
    viewPort: 7327,
    sessionId: checkedSessionId("pinned-session"),
    lastModified: 2_000,
    startedAt: 1_500,
    heading: "架空の見出し",
    worktree: "fictional-tree",
    inCurrentWorktree: true,
    pin: { pinnedAt: 1_000, expiresAt: 2_000 + 30 * 86_400_000 },
  },
]

describe("createCommandRouter（session.setSessionPin）", () => {
  it("通ったら、いま出しているパックとモードで頼み、引き直した一覧を current 無しで流し直す", async () => {
    const { commands, observe, pinRequests, answerPinWith, emitted, restarts } = startRouter()
    observe(CHARACTER_EVENT)
    observe(CHAT_MODE_EVENT)
    answerPinWith({ kind: "changed", choices: PINNED_CHOICES })

    expect(
      await commands.session.setSessionPin({ sessionId: "pinned-session", pinned: true }),
    ).toEqual({ ok: true })

    expect(pinRequests).toEqual([
      { sessionId: "pinned-session", pinned: true, pack: "fictional", chat: true },
    ])
    expect(emitted).toEqual([{ kind: "sessions-changed", sessions: PINNED_CHOICES }])
    expect(emitted[0]).not.toHaveProperty("current")
    expect(restarts).toEqual([])
  })

  it.each([
    ["unlisted", FRAME_ERROR_REASON.sessionPinUnlisted],
    ["full", FRAME_ERROR_REASON.sessionPinFull],
  ] as const)("断られた理由 %s を定型文で返し、一覧を流さない", async (reason, expected) => {
    const { commands, observe, answerPinWith, emitted } = startRouter()
    observe(CHARACTER_EVENT)
    answerPinWith({ kind: "refused", reason })

    expect(
      await commands.session.setSessionPin({ sessionId: "pinned-session", pinned: true }),
    ).toEqual({ ok: false, reason: expected })
    expect(emitted).toEqual([])
  })

  it("ターン進行中も受ける", async () => {
    const { commands, observe, pinRequests } = startRouter()
    observe(CHARACTER_EVENT)
    observe(REQUEST_EVENT)

    expect(
      await commands.session.setSessionPin({ sessionId: "pinned-session", pinned: false }),
    ).toEqual({ ok: true })
    expect(pinRequests).toHaveLength(1)
  })

  it("パックがまだ届いていない間は一覧に無いものとして断り、口を呼ばない", async () => {
    const { commands, pinRequests } = startRouter()

    expect(
      await commands.session.setSessionPin({ sessionId: "pinned-session", pinned: true }),
    ).toEqual({ ok: false, reason: FRAME_ERROR_REASON.sessionPinUnlisted })
    expect(pinRequests).toEqual([])
  })

  it("セッションの ID の綴りでないものは契約で断る", async () => {
    const { commands, observe, pinRequests } = startRouter()
    observe(CHARACTER_EVENT)

    await expect(
      commands.session.setSessionPin({ sessionId: "../pinned-session", pinned: true }),
    ).rejects.toThrow("Input validation failed")
    expect(pinRequests).toEqual([])
  })
})
