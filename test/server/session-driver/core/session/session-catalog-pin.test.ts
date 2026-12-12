import { describe, expect, it } from "vitest"

import {
  createSessionCatalog,
  type SessionCatalog,
  type TranscriptPresence,
} from "../../../../../src/server/session-driver/core/session/session-catalog.ts"
import { MAX_SESSION_CHOICES } from "../../../../../src/shared/session/session-choice.ts"
import {
  CHAT_TAG,
  choiceOf,
  CWD,
  OTHER_CWD,
  OTHER_PACK_TAG,
  sessionRecord,
  TAG,
} from "../../../../fixture/session-catalog-record.ts"
import { createMemoryPinStore, type MemoryPinStore } from "../../../../fixture/session-catalog.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"
import { settle } from "../../../../fixture/session-launch.ts"

const DAY_MS = 86_400_000

/** transcript を消すまでの日数の既定（SDK の `cleanupPeriodDays` の既定）。 */
const DEFAULT_DAYS = 30

function pinCatalog(options: {
  readonly sessions: unknown
  readonly pins: readonly (readonly [string, number])[]
  readonly readCleanupPeriodDays?: () => Promise<unknown>
  readonly transcriptPresence?: (sessionId: string) => Promise<TranscriptPresence>
}): { readonly catalog: SessionCatalog; readonly store: MemoryPinStore } {
  const store = createMemoryPinStore(
    new Map(options.pins.map(([sessionId, pinnedAt]) => [checkedSessionId(sessionId), pinnedAt])),
  )
  return {
    catalog: createSessionCatalog({
      read: () => Promise.resolve(options.sessions),
      readCleanupPeriodDays: options.readCleanupPeriodDays ?? (() => Promise.resolve(DEFAULT_DAYS)),
      transcriptPresence: options.transcriptPresence ?? (() => Promise.resolve("found")),
      pinStore: store,
      writeTitle: () => Promise.resolve("written"),
      now: () => 1_000,
      cwd: CWD,
    }),
    store,
  }
}

describe("createSessionCatalog のピン", () => {
  it("ピンのセッションは上限の件数より古くても同じパック・モードの一覧に載り、挿した時刻と消える見込みの時刻が付く", async () => {
    const recent = Array.from({ length: MAX_SESSION_CHOICES + 1 }, (_unused, index) =>
      sessionRecord({ sessionId: `s-${String(index)}`, lastModified: 10_000 + index, tag: TAG }),
    )
    const { catalog } = pinCatalog({
      sessions: [
        ...recent,
        sessionRecord({ sessionId: "s-chat", lastModified: 300, tag: CHAT_TAG }),
        sessionRecord({ sessionId: "s-other-pack", lastModified: 200, tag: OTHER_PACK_TAG }),
      ],
      pins: [
        ["s-0", 500],
        ["s-chat", 600],
        ["s-other-pack", 700],
      ],
    })

    const listed = await catalog.listChoices(TAG)
    expect(listed).toHaveLength(MAX_SESSION_CHOICES + 1)
    expect(listed.at(-1)).toEqual(
      choiceOf("s-0", 10_000, {
        pin: { pinnedAt: 500, expiresAt: 10_000 + DEFAULT_DAYS * DAY_MS },
      }),
    )
    expect(listed.filter((choice) => choice.pin !== undefined).map((c) => c.sessionId)).toEqual([
      "s-0",
    ])
    expect((await catalog.listChoices(CHAT_TAG)).map((choice) => choice.pin)).toEqual([
      { pinnedAt: 600, expiresAt: 300 + DEFAULT_DAYS * DAY_MS },
    ])
  })

  it("上限の件数より古いピンでない行は載らない", async () => {
    const recent = Array.from({ length: MAX_SESSION_CHOICES + 2 }, (_unused, index) =>
      sessionRecord({ sessionId: `s-${String(index)}`, lastModified: 10_000 + index, tag: TAG }),
    )
    const { catalog } = pinCatalog({ sessions: recent, pins: [["s-0", 500]] })

    const ids = (await catalog.listChoices(TAG)).map((choice) => choice.sessionId)
    expect(ids).toContain("s-0")
    expect(ids).not.toContain("s-1")
  })

  it("消える見込みの時刻は、最終更新に SDK の実効の日数を足した時刻", async () => {
    const { catalog } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-pinned", lastModified: 5_000, tag: TAG })],
      pins: [["s-pinned", 100]],
      readCleanupPeriodDays: () => Promise.resolve(7),
    })

    expect((await catalog.listChoices(TAG))[0]?.pin).toEqual({
      pinnedAt: 100,
      expiresAt: 5_000 + 7 * DAY_MS,
    })
  })

  it.each<[string, () => Promise<unknown>]>([
    ["読めない", () => Promise.reject(new Error("架空の読み取り失敗"))],
    ["無い", () => Promise.resolve(undefined)],
    ["0 の", () => Promise.resolve(0)],
    ["負の数の", () => Promise.resolve(-3)],
    ["整数でない", () => Promise.resolve(1.5)],
    ["数でない", () => Promise.resolve("7")],
  ])("日数が%sときは30日で数える", async (_name, readCleanupPeriodDays) => {
    const { catalog } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-pinned", lastModified: 5_000, tag: TAG })],
      pins: [["s-pinned", 100]],
      readCleanupPeriodDays,
    })

    expect((await catalog.listChoices(TAG))[0]?.pin?.expiresAt).toBe(5_000 + 30 * DAY_MS)
  })

  it("読んだ一覧に無いピンは transcript を確かめ、無いときだけ保存先から消す。見つかった・確かめられなかったときは残す", async () => {
    const checked: string[] = []
    const { catalog, store } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-listed", lastModified: 5_000, tag: TAG })],
      pins: [
        ["s-listed", 1],
        ["s-gone", 2],
        ["s-elsewhere", 3],
        ["s-unknown", 4],
      ],
      transcriptPresence: (sessionId) => {
        checked.push(sessionId)
        if (sessionId === "s-gone") {
          return Promise.resolve("missing")
        }
        return sessionId === "s-elsewhere"
          ? Promise.resolve("found")
          : Promise.reject(new Error("架空の読み取り失敗"))
      },
    })

    await catalog.listChoices(TAG)
    await settle()

    expect(checked.toSorted()).toEqual(["s-elsewhere", "s-gone", "s-unknown"])
    expect([...store.saved().keys()].toSorted()).toEqual(["s-elsewhere", "s-listed", "s-unknown"])
  })

  it("一覧が読めなかったときは、ピンを確かめも消しもしない", async () => {
    const checked: string[] = []
    const store = createMemoryPinStore(new Map([[checkedSessionId("s-pinned"), 1]]))
    const catalog = createSessionCatalog({
      read: () => Promise.reject(new Error("架空の読み取り失敗")),
      readCleanupPeriodDays: () => Promise.resolve(DEFAULT_DAYS),
      transcriptPresence: (sessionId) => {
        checked.push(sessionId)
        return Promise.resolve("missing")
      },
      pinStore: store,
      writeTitle: () => Promise.resolve("written"),
      now: () => 1_000,
      cwd: CWD,
    })

    await catalog.listChoices(TAG)
    await settle()

    expect(checked).toEqual([])
    expect([...store.saved().keys()]).toEqual(["s-pinned"])
  })

  it("transcript の確かめが終わらなくても、一覧は返る", async () => {
    const { catalog } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-listed", lastModified: 5_000, tag: TAG })],
      pins: [["s-gone", 2]],
      transcriptPresence: () => new Promise(() => {}),
    })

    expect((await catalog.listChoices(TAG)).map((choice) => choice.sessionId)).toEqual(["s-listed"])
  })

  it("読み直すと、保存先のピンも読み直す", async () => {
    const { catalog, store } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-a", lastModified: 5_000, tag: TAG })],
      pins: [],
    })
    await catalog.listChoices(TAG)

    // ほかの tsukumo が挿したことにする。
    store.add(checkedSessionId("s-a"), 900)
    expect((await catalog.listChoices(TAG))[0]?.pin).toBeUndefined()
    await catalog.refresh()

    expect((await catalog.listChoices(TAG))[0]?.pin?.pinnedAt).toBe(900)
  })
})

/** 作業ツリーごとのピンの上限。 */
const PIN_LIMIT = 5

describe("createSessionCatalog の setPin", () => {
  it("挿すと保存先に挿した時刻を書き、引き直した一覧のその行にピンが付く", async () => {
    const { catalog, store } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-a", lastModified: 5_000, tag: TAG })],
      pins: [],
    })

    expect(await catalog.setPin(checkedSessionId("s-a"), true, TAG)).toEqual({
      kind: "changed",
      choices: [
        choiceOf("s-a", 5_000, { pin: { pinnedAt: 1_000, expiresAt: 5_000 + 30 * DAY_MS } }),
      ],
    })
    expect(store.saved()).toEqual(new Map([["s-a", 1_000]]))
  })

  it("二度届いても結果は同じで、挿した時刻は変わらない", async () => {
    let now = 1_000
    const store = createMemoryPinStore()
    const catalog = createSessionCatalog({
      read: () =>
        Promise.resolve([sessionRecord({ sessionId: "s-a", lastModified: 5_000, tag: TAG })]),
      readCleanupPeriodDays: () => Promise.resolve(DEFAULT_DAYS),
      transcriptPresence: () => Promise.resolve("found"),
      pinStore: store,
      writeTitle: () => Promise.resolve("written"),
      now: () => now,
      cwd: CWD,
    })

    const first = await catalog.setPin(checkedSessionId("s-a"), true, TAG)
    now = 2_000
    const second = await catalog.setPin(checkedSessionId("s-a"), true, TAG)

    expect(second).toEqual(first)
    expect(store.saved()).toEqual(new Map([["s-a", 1_000]]))
  })

  it("外すと保存先から消え、引き直した一覧のピンも消える。一覧に無いセッションも外せる", async () => {
    const { catalog, store } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-a", lastModified: 5_000, tag: TAG })],
      pins: [
        ["s-a", 100],
        ["s-elsewhere", 200],
      ],
    })

    expect(await catalog.setPin(checkedSessionId("s-a"), false, TAG)).toEqual({
      kind: "changed",
      choices: [choiceOf("s-a", 5_000)],
    })
    expect(await catalog.setPin(checkedSessionId("s-elsewhere"), false, TAG)).toEqual({
      kind: "changed",
      choices: [choiceOf("s-a", 5_000)],
    })
    expect(store.saved()).toEqual(new Map())
  })

  it("一覧に無いセッションには挿さない", async () => {
    const { catalog, store } = pinCatalog({
      sessions: [sessionRecord({ sessionId: "s-chat", lastModified: 5_000, tag: CHAT_TAG })],
      pins: [],
    })

    expect(await catalog.setPin(checkedSessionId("s-chat"), true, TAG)).toEqual({
      kind: "refused",
      reason: "unlisted",
    })
    expect(await catalog.setPin(checkedSessionId("s-unknown"), true, TAG)).toEqual({
      kind: "refused",
      reason: "unlisted",
    })
    expect(store.saved()).toEqual(new Map())
  })

  describe("いまの作業ツリーのピンが上限に達しているとき", () => {
    const pinnedHere = Array.from(
      { length: PIN_LIMIT },
      (_unused, index) => `s-pinned-${String(index)}`,
    )
    const sessions = [
      ...pinnedHere.map((sessionId, index) =>
        sessionRecord({ sessionId, lastModified: 1_000 + index, tag: TAG }),
      ),
      sessionRecord({ sessionId: "s-free", lastModified: 900, tag: TAG }),
      sessionRecord({ sessionId: "s-other-pinned", lastModified: 800, tag: TAG, cwd: OTHER_CWD }),
      sessionRecord({ sessionId: "s-other-free", lastModified: 700, tag: TAG, cwd: OTHER_CWD }),
    ]
    const pins = [...pinnedHere, "s-other-pinned"].map((sessionId) => [sessionId, 100] as const)

    it("ピンでない行への挿しは断り、保存先に書かない", async () => {
      const { catalog, store } = pinCatalog({ sessions, pins })

      expect(await catalog.setPin(checkedSessionId("s-free"), true, TAG)).toEqual({
        kind: "refused",
        reason: "full",
      })
      expect(store.saved().has(checkedSessionId("s-free"))).toBe(false)
    })

    it("すでにピンの行への挿しは通る", async () => {
      const { catalog } = pinCatalog({ sessions, pins })

      expect((await catalog.setPin(checkedSessionId("s-pinned-0"), true, TAG)).kind).toBe("changed")
    })

    it("ほかの作業ツリーのピンは数えないので、1つ外すと挿せる", async () => {
      const { catalog } = pinCatalog({ sessions, pins })

      await catalog.setPin(checkedSessionId("s-pinned-0"), false, TAG)

      expect((await catalog.setPin(checkedSessionId("s-free"), true, TAG)).kind).toBe("changed")
    })
  })
})
