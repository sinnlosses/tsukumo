import { describe, expect, it } from "vitest"

import { FRAME_ERROR_REASON } from "../../src/shared/frame-error-reason.ts"
import type { SessionChoice } from "../../src/shared/session/session-choice.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { CHAT_MODE_EVENT, REQUEST_EVENT, startRouter } from "../fixture/command-router.ts"
import { CHARACTER_EVENT, sessionInfoEvent } from "../fixture/session-event.ts"
import { checkedSessionId } from "../fixture/session-id.ts"
import { checkedTaskId } from "../fixture/task-id.ts"

const CURRENT = "current-session"
const OTHER = "other-session"

function choiceOf(sessionId: string, heading: string): SessionChoice {
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified: 2_000,
    startedAt: 1_500,
    heading,
    worktree: "fictional-tree",
    inCurrentWorktree: true,
  }
}

const LISTED: SessionEvent = {
  kind: "sessions-changed",
  sessions: [choiceOf(CURRENT, "架空のいまの題"), choiceOf(OTHER, "架空のほかの題")],
}

const RENAMED_CHOICES = [choiceOf(CURRENT, "架空のいまの題"), choiceOf(OTHER, "架空の付け直した題")]

const TURN_FINISHED_EVENT = {
  kind: "turn-finished",
  outcome: { kind: "completed" },
} satisfies SessionEvent

const BACKGROUND_TASKS_EVENT = {
  kind: "background-tasks-changed",
  tasks: [{ taskId: checkedTaskId("t1"), kind: "shell", description: "架空のバックグラウンド" }],
} satisfies SessionEvent

/** パックが届き、いまのセッションとほかの1件が一覧に載った受け手。 */
function startListedRouter() {
  const router = startRouter()
  router.observe(CHARACTER_EVENT)
  router.observe(sessionInfoEvent({ sessionId: checkedSessionId(CURRENT) }))
  router.observe(LISTED)
  return router
}

describe("createCommandRouter（session.renameSession）", () => {
  it("通ったら、前後の空白を落とした題といま出しているパックとモードで頼み、引き直した一覧を current 無しで流し直す", async () => {
    const { commands, observe, renameRequests, answerRenameWith, emitted, restarts } =
      startListedRouter()
    observe(CHAT_MODE_EVENT)
    answerRenameWith({ kind: "renamed", choices: RENAMED_CHOICES })

    expect(
      await commands.session.renameSession({ sessionId: OTHER, title: "  架空の付け直した題 " }),
    ).toEqual({ ok: true })

    expect(renameRequests).toEqual([
      { sessionId: OTHER, title: "架空の付け直した題", pack: "fictional", chat: true },
    ])
    expect(emitted).toEqual([{ kind: "sessions-changed", sessions: RENAMED_CHOICES }])
    expect(emitted[0]).not.toHaveProperty("current")
    expect(restarts).toEqual([])
  })

  it.each([
    ["空白だけ", "   "],
    ["改行入り", "架空の\n題"],
    ["25字", "架".repeat(25)],
  ])("%s の題は断り、口を呼ばない", async (_label, title) => {
    const { commands, renameRequests, emitted } = startListedRouter()

    expect(await commands.session.renameSession({ sessionId: OTHER, title })).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.sessionTitleInvalid,
    })
    expect(renameRequests).toEqual([])
    expect(emitted).toEqual([])
  })

  it("24字の題は通す", async () => {
    const { commands, renameRequests } = startListedRouter()

    expect(
      await commands.session.renameSession({ sessionId: OTHER, title: "架".repeat(24) }),
    ).toEqual({ ok: true })
    expect(renameRequests).toHaveLength(1)
  })

  it("一覧に無いセッションは断り、口を呼ばない", async () => {
    const { commands, renameRequests } = startListedRouter()

    expect(
      await commands.session.renameSession({ sessionId: "unlisted-session", title: "架空の題" }),
    ).toEqual({ ok: false, reason: FRAME_ERROR_REASON.sessionTitleUnlisted })
    expect(renameRequests).toEqual([])
  })

  it("パックがまだ届いていない間は一覧に無いものとして断る", async () => {
    const { commands, observe, renameRequests } = startRouter()
    observe(LISTED)

    expect(await commands.session.renameSession({ sessionId: OTHER, title: "架空の題" })).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.sessionTitleUnlisted,
    })
    expect(renameRequests).toEqual([])
  })

  it("別のウィンドウで使用中のセッションは断る", async () => {
    const { commands, occupiedElsewhere, renameRequests } = startListedRouter()
    occupiedElsewhere.add(OTHER)

    expect(await commands.session.renameSession({ sessionId: OTHER, title: "架空の題" })).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.sessionTitleBusy,
    })
    expect(renameRequests).toEqual([])
  })

  it.each([
    ["ターン進行中", [REQUEST_EVENT]],
    ["委譲中", [REQUEST_EVENT, TURN_FINISHED_EVENT, BACKGROUND_TASKS_EVENT]],
  ] as const)("%s のいまのセッションは断る", async (_label, events) => {
    const { commands, observe, renameRequests, stub } = startListedRouter()
    for (const event of events) {
      observe(event)
    }

    expect(await commands.session.renameSession({ sessionId: CURRENT, title: "架空の題" })).toEqual(
      { ok: false, reason: FRAME_ERROR_REASON.sessionTitleBusy },
    )
    expect(renameRequests).toEqual([])
    expect(stub.calls).toEqual([])
  })

  it("ターン進行中でも、いまでないセッションには付けられる", async () => {
    const { commands, observe, renameRequests } = startListedRouter()
    observe(REQUEST_EVENT)

    expect(await commands.session.renameSession({ sessionId: OTHER, title: "架空の題" })).toEqual({
      ok: true,
    })
    expect(renameRequests).toHaveLength(1)
  })

  it("書けなかったら failed の定型文を返し、一覧を流さない", async () => {
    const { commands, answerRenameWith, emitted, stub } = startListedRouter()
    answerRenameWith({ kind: "failed" })

    expect(await commands.session.renameSession({ sessionId: CURRENT, title: "架空の題" })).toEqual(
      { ok: false, reason: FRAME_ERROR_REASON.sessionTitleWriteFailed },
    )
    expect(emitted).toEqual([])
    expect(stub.calls).toEqual([])
  })

  it("いまのセッションに付けたら駆動へ伝え、ほかの行に付けたときは伝えない", async () => {
    const { commands, stub } = startListedRouter()

    await commands.session.renameSession({ sessionId: OTHER, title: "架空の題" })
    expect(stub.calls).toEqual([])

    await commands.session.renameSession({ sessionId: CURRENT, title: "架空の題" })
    expect(stub.calls).toEqual(["noteUserTitle"])
  })
})
