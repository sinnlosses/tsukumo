import { describe, expect, it } from "vitest"

import {
  createFakeSessionCatalog,
  readFakeRestoredEvents,
} from "../../../../../src/server/session-driver/adapter/fake/fake-session-resume.ts"
import type { FakeSession } from "../../../../../src/server/session-driver/adapter/fake/fake-session.ts"
import { bundledFakeSession } from "../../../../fixture/bundled-fake-session.ts"
import {
  assistantMessage,
  SPEAK_TOOL_FULL_NAME,
  userMessage,
} from "../../../../fixture/sdk-message.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

const TAG = "tsukumo:架空のパック@7327"
const CWD = "/work/fictional-tree"
const NOW = (): number => 1_000

function session(): FakeSession {
  return {
    opening: [],
    turns: [
      { name: "with-resume", resume: "past-1", steps: [] },
      { name: "without-resume", resume: undefined, steps: [] },
      { name: "dangling-resume", resume: "past-missing", steps: [] },
    ],
    pastSessions: [
      {
        sessionId: checkedSessionId("past-1"),
        messages: [
          userMessage("架空の依頼"),
          assistantMessage([
            {
              type: "tool_use",
              id: "speak-1",
              name: SPEAK_TOOL_FULL_NAME,
              input: { text: "架空のセリフ", expression: "default" },
            },
          ]),
        ],
      },
    ],
    sessionDigests: {},
    usageReview: { review: [], proposal: [] },
  }
}

describe("createFakeSessionCatalog", () => {
  it("続きを持つ場面を名指ししたときだけ、その ID を切り替え先に出す", async () => {
    const choices = await createFakeSessionCatalog(session(), "with-resume", CWD, NOW).listChoices(
      TAG,
    )

    expect(choices.map((choice) => choice.sessionId)).toEqual(["past-1"])
  })

  it("出す1件は、起こした作業ディレクトリの名前のいまの作業ツリーの行", async () => {
    const choices = await createFakeSessionCatalog(session(), "with-resume", CWD, NOW).listChoices(
      TAG,
    )

    expect(choices).toEqual([
      expect.objectContaining({ worktree: "fictional-tree", inCurrentWorktree: true }),
    ])
  })

  it.each([["without-resume"], ["dangling-resume"], ["unknown-scene"], [undefined]])(
    "場面が %s のときは切り替え先が空",
    async (scene) => {
      expect(await createFakeSessionCatalog(session(), scene, CWD, NOW).listChoices(TAG)).toEqual(
        [],
      )
    },
  )

  it("挿したピンはメモリだけに持って一覧の行に付け、外すと消える。一覧に無いIDには挿せない", async () => {
    const catalog = createFakeSessionCatalog(session(), "with-resume", CWD, NOW)
    const past = checkedSessionId("past-1")

    expect(await catalog.setPin(past, true, TAG)).toEqual({
      kind: "changed",
      choices: [
        expect.objectContaining({
          sessionId: "past-1",
          pin: { pinnedAt: 1_000, expiresAt: 30 * 86_400_000 },
        }),
      ],
    })
    expect(await catalog.setPin(checkedSessionId("past-missing"), true, TAG)).toEqual({
      kind: "refused",
      reason: "unlisted",
    })
    expect(await catalog.setPin(past, false, TAG)).toEqual({
      kind: "changed",
      choices: [expect.not.objectContaining({ pin: expect.anything() })],
    })
  })
})

describe("readFakeRestoredEvents", () => {
  it("過去の transcript を依頼から始まる並びに組み直す", () => {
    const events = readFakeRestoredEvents(session(), checkedSessionId("past-1"), ["default"])

    expect(events.map(({ event }) => event.kind)).toEqual([
      "request",
      "speech",
      "speak-drawn",
      "turn-finished",
    ])
  })

  it("知らない ID は空", () => {
    expect(
      readFakeRestoredEvents(session(), checkedSessionId("past-missing"), ["default"]),
    ).toEqual([])
  })
})

describe("同梱の疑似セッション", () => {
  it("どの場面の resume も pastSessions の ID を指している", () => {
    const bundled = bundledFakeSession()
    const ids = bundled.pastSessions.map((past) => past.sessionId)

    expect(ids.length).toBeGreaterThan(0)
    for (const scene of bundled.turns) {
      if (scene.resume !== undefined) {
        expect(ids).toContain(scene.resume)
      }
    }
  })
})
