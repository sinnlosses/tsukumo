import { describe, expect, it } from "vitest"

import {
  createFakeSessionCatalog,
  readFakeRestoredEvents,
} from "../../../../../src/server/session-driver/adapter/fake/fake-session-resume.ts"
import type { FakeSession } from "../../../../../src/server/session-driver/adapter/fake/fake-session.ts"
import type { SessionChoice } from "../../../../../src/shared/session/session-choice.ts"
import { bundledFakeSession } from "../../../../fixture/bundled-fake-session.ts"
import {
  assistantMessage,
  SPEAK_TOOL_FULL_NAME,
  userMessage,
} from "../../../../fixture/sdk-message.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

const TAG = "tsukumo:架空のパック@1"
const CWD = "/work/fictional-tree"
const NOW = (): number => 1_000

const SCRIPTED_CHOICES: readonly SessionChoice[] = [
  {
    markNumber: 1,
    sessionId: checkedSessionId("listed-1"),
    lastModified: 2_000,
    startedAt: 1_500,
    heading: "架空の台本の題1",
    worktree: "fictional-main",
    inCurrentWorktree: true,
  },
  {
    markNumber: 1,
    sessionId: checkedSessionId("listed-2"),
    lastModified: 1_000,
    startedAt: 500,
    heading: "架空の台本の題2",
    worktree: "fictional-main",
    inCurrentWorktree: true,
    pin: { pinnedAt: 400, expiresAt: 1_000 + 30 * 86_400_000 },
  },
]

function session(): FakeSession {
  return {
    opening: [],
    turns: [
      { name: "with-resume", resume: "past-1", steps: [] },
      { name: "without-resume", resume: undefined, steps: [] },
      { name: "dangling-resume", resume: "past-missing", steps: [] },
      {
        name: "listed",
        resume: "past-1",
        steps: [
          {
            afterMs: 0,
            event: {
              kind: "sessions-changed",
              sessions: [],
              current: checkedSessionId("listed-1"),
            },
            waitForAnswer: false,
          },
          {
            afterMs: 0,
            event: { kind: "sessions-changed", sessions: SCRIPTED_CHOICES },
            waitForAnswer: false,
          },
        ],
      },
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
    sessionTurnLists: {},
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

  it("場面が一覧を流すなら、続きより先にその最後の一覧を返す", async () => {
    const choices = await createFakeSessionCatalog(session(), "listed", CWD, NOW).listChoices(TAG)

    expect(choices).toEqual(SCRIPTED_CHOICES)
  })

  it("一覧にあるIDは、場面が流す一覧と過去のセッションの分", async () => {
    expect(await createFakeSessionCatalog(session(), "listed", CWD, NOW).listedIds()).toEqual({
      kind: "read",
      ids: new Set(["listed-1", "listed-2", "past-1"]),
    })
  })

  it("題を付けると、その行の見出しだけが変わり、ほかの行とピンは残る", async () => {
    const catalog = createFakeSessionCatalog(session(), "listed", CWD, NOW)

    expect(await catalog.rename(checkedSessionId("listed-1"), "架空の付けた題", TAG)).toEqual({
      kind: "renamed",
      choices: [{ ...SCRIPTED_CHOICES[0], heading: "架空の付けた題" }, SCRIPTED_CHOICES[1]],
    })
  })

  it("台本でピンの行を外すと、その行のピンだけが消えて行は残る", async () => {
    const catalog = createFakeSessionCatalog(session(), "listed", CWD, NOW)

    const change = await catalog.setPin(checkedSessionId("listed-2"), false, TAG)

    expect(change).toEqual({
      kind: "changed",
      choices: [SCRIPTED_CHOICES[0], expect.not.objectContaining({ pin: expect.anything() })],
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
