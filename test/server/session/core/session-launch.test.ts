import { describe, expect, it } from "vitest"

import type { DriverBeginning } from "../../../../src/server/session-driver/core/hibernation.ts"
import {
  createSessionCatalog,
  type SessionMarkNote,
} from "../../../../src/server/session-driver/core/session/session-catalog.ts"
import { sessionTag } from "../../../../src/server/session-driver/core/session/session-mark.ts"
import type { SessionLaunchRequest } from "../../../../src/server/session/core/command-session-port.ts"
import {
  createSessionLaunch,
  type SessionLaunchPorts,
} from "../../../../src/server/session/core/session-launch.ts"
import type { SessionChoice } from "../../../../src/shared/session/session-choice.ts"
import type { RestoredEvent, SessionEvent } from "../../../../src/shared/session/session-event.ts"
import type { SessionId } from "../../../../src/shared/session/session-id.ts"
import { characterPackName } from "../../../fixture/character.ts"
import { knownRestored } from "../../../fixture/restored-event.ts"
import { pinlessCatalogPorts } from "../../../fixture/session-catalog.ts"
import { createStubDriver, outgoingPrompt } from "../../../fixture/session-driver.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import {
  CHAT_TOPICS,
  CHOICES,
  createHarness,
  modeOf,
  type Pack,
  PREVIOUS_WORK,
  REMEMBERED_LINES,
  settle,
} from "../../../fixture/session-launch.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"

describe("createSessionLaunch", () => {
  it("新規で起こすと、前のセッションを探さず、履歴を流さない", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    await settle()

    expect(harness.calls).toEqual([
      "choosePack:initial",
      "readSessionDefault",
      "listSessions:tsukumo-spirit:work",
      "startDriver:tsukumo-spirit:work:",
    ])
    expect(harness.events.map((event) => event.kind)).toEqual([
      "character-changed",
      "items-changed",
      "chat-mode-changed",
      "session-default-changed",
      "background-models-changed",
      "speaking-pace-changed",
      "gear-preferences-changed",
      "sessions-changed",
    ])
    expect(harness.driverEvents).toContainEqual({
      kind: "sessions-changed",
      sessions: CHOICES,
      current: undefined,
    })
  })

  it("駆動を返す前に、続きの履歴を流し終えている", async () => {
    // 読み終わるのがタイマーの後になる再生。待たずに返すと、返った時点ではまだ流れていない。
    const harness = createHarness({
      restoreEvents: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(knownRestored([{ kind: "utterance", text: "架空のターンの本文" }]))
          }, 0)
        }),
    })

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: true,
      resume: PREVIOUS_WORK,
    })

    // 起こし直しの `hello` はここで配られる（session-manager の restart）ので、履歴が
    // 入っていないと画面は既定の表情で描いたあとに続きの表情へもう一度飛ぶ。
    expect(harness.restoredEvents.map((event) => event.kind)).toEqual(["utterance"])
  })

  it("再生が失敗しても駆動は動き続ける", async () => {
    const harness = createHarness({
      restoreEvents: () => Promise.reject(new Error("架空の読み取り失敗")),
    })

    const driver = await createSessionLaunch(harness.ports)(
      harness.receive,
      harness.receiveRestored,
      {
        selection: { by: "initial" },
        chat: false,
        resume: PREVIOUS_WORK,
      },
    )
    await settle()
    driver.prompt(outgoingPrompt("架空の依頼"), "request")

    expect(harness.events.map((event) => event.kind)).toEqual([
      "character-changed",
      "items-changed",
      "chat-mode-changed",
      "session-default-changed",
      "background-models-changed",
      "speaking-pace-changed",
      "gear-preferences-changed",
      "sessions-changed",
    ])
    expect(harness.stub.calls).toEqual(["prompt:request:架空の依頼"])
    expect(harness.diagnosticEntries).toEqual([
      {
        flow: "swallowed-failure",
        at: 1_000,
        place: { feature: "session", place: "restore-events" },
        errorName: "Error",
        errorCode: "none",
      },
    ])
  })

  it("画面から選んで起こし直したときだけ、そのパックを覚える", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "name", name: characterPackName("kagami") },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    expect(harness.calls).toContain("rememberPack:kagami")
    expect(harness.calls).toContain("startDriver:kagami:work:prev-work-session")
  })

  it("保存の行から戻す代だけを休止で始め、そのパックは覚えず、履歴は流す", async () => {
    const begun: DriverBeginning[] = []
    const harness = createHarness({
      startDriver: (seed) => {
        begun.push(seed.begins)
        return harness.stub.driver
      },
    })
    const launch = createSessionLaunch(harness.ports)

    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "restored", name: characterPackName("kagami") },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    expect(begun).toEqual(["dormant", "awake"])
    expect(harness.calls).toContain("restoreEvents:prev-work-session")
    expect(harness.calls.some((call) => call.startsWith("rememberPack:"))).toBe(false)
  })

  it("雑談で新規に起こすと、雑談の駆動を新規で起こす（仕事の続きを拾わない）", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: true,
      resume: { by: "new" },
    })
    await settle()

    expect(harness.calls).toEqual([
      "choosePack:initial",
      "readChatTopics:tsukumo-spirit",
      "readRememberedLines:tsukumo-spirit",
      "readSessionDefault",
      "listSessions:tsukumo-spirit:chat",
      "startDriver:tsukumo-spirit:chat:",
    ])
  })

  it("雑談で起こすと、写しから取り出した最近の話題と覚えたことの一覧を chat-mode-changed のすぐあとに順に流す", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: true,
      resume: PREVIOUS_WORK,
    })
    await settle()

    const modeChangedAt = harness.driverEvents.findIndex(
      (event) => event.kind === "chat-mode-changed",
    )
    expect(harness.driverEvents.slice(modeChangedAt + 1, modeChangedAt + 3)).toEqual([
      { kind: "chat-topics-changed", topics: CHAT_TOPICS },
      { kind: "remembered-lines-changed", lines: REMEMBERED_LINES },
    ])
  })

  it("仕事で起こすときは写しを読まず、最近の話題も覚えたことも流さない", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    expect(harness.calls.some((call) => call.startsWith("readChatTopics:"))).toBe(false)
    expect(harness.calls.some((call) => call.startsWith("readRememberedLines:"))).toBe(false)
    expect(harness.events.some((event) => event.kind === "chat-topics-changed")).toBe(false)
    expect(harness.events.some((event) => event.kind === "remembered-lines-changed")).toBe(false)
  })

  it("画面から選んだセッションは、そのIDの続きから起こす", async () => {
    const harness = createHarness()

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: false,
      resume: { by: "id", sessionId: checkedSessionId("other-session") },
    })
    await settle()

    expect(harness.calls).toEqual([
      "choosePack:current",
      "readSessionDefault",
      "listSessions:tsukumo-spirit:work",
      "startDriver:tsukumo-spirit:work:other-session",
      "restoreEvents:other-session",
    ])
    expect(harness.driverEvents).toContainEqual({
      kind: "sessions-changed",
      sessions: CHOICES,
      current: "other-session",
    })
  })

  it("起こし直しは transcript の一覧を読まず、読み直しを待たずに駆動を返す", async () => {
    const calls: string[] = []
    // 最初の1回だけ読み終わり、読み直しはいつまでも終わらない。
    let reads = 0
    const catalog = createSessionCatalog({
      read: () => {
        reads += 1
        calls.push("read")
        return reads === 1
          ? Promise.resolve([
              {
                sessionId: "s-work",
                lastModified: 200,
                cwd: "/work/fictional",
                tag: sessionTag("tsukumo-spirit", false, checkedSessionSlot(1)),
              },
              {
                sessionId: "s-chat",
                lastModified: 100,
                cwd: "/work/fictional",
                tag: sessionTag("tsukumo-spirit", true, checkedSessionSlot(1)),
              },
            ])
          : new Promise(() => {})
      },
      now: () => 1_000,
      cwd: "/work/fictional",
      ...pinlessCatalogPorts(),
    })
    const harness = createHarness({
      listSessions: (pack, chat) =>
        catalog.listChoices(sessionTag(pack.name, chat, checkedSessionSlot(1))),
      refreshSessions: () => catalog.refresh(),
      startDriver: (seed) => {
        const resumeId = seed.start.kind === "resume" ? seed.start.sessionId : ""
        calls.push(`startDriver:${modeOf(seed.chat)}:${resumeId}`)
        return harness.stub.driver
      },
    })
    const launch = createSessionLaunch(harness.ports)
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    calls.length = 0

    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: true,
      resume: { by: "new" },
    })
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: false,
      resume: { by: "new" },
    })

    // 読むのは駆動を起こしたあとの読み直しだけで、どちらの起こし直しもそれを待たずに返っている。
    expect(calls).toEqual(["startDriver:chat:", "read", "startDriver:work:", "read"])
  })

  it("読み直しが終わったら、読み直した切り替え先の一覧をもう一度流す", async () => {
    const refreshed = [{ ...CHOICES[0], heading: "架空の見出しその3" }]
    let refreshedYet = false
    const harness = createHarness({
      refreshSessions: () => {
        refreshedYet = true
        return Promise.resolve("refreshed")
      },
      listSessions: () => Promise.resolve(refreshedYet ? refreshed : CHOICES),
    })

    const launch = createSessionLaunch(harness.ports)
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    await settle()
    harness.driverEvents.length = 0
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    expect(harness.driverEvents.filter((event) => event.kind === "sessions-changed")).toEqual([
      { kind: "sessions-changed", sessions: CHOICES, current: "prev-work-session" },
      { kind: "sessions-changed", sessions: refreshed, current: "prev-work-session" },
    ])
  })

  it("最初の代は駆動を一覧の読みより先に起こし、一覧は読み終えたときに流し、読み直さない", async () => {
    const listed = Promise.withResolvers<typeof CHOICES>()
    const harness = createHarness({
      listSessions: () => listed.promise,
    })

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    await settle()

    expect(harness.calls).toContain("startDriver:tsukumo-spirit:work:")
    expect(harness.driverEvents.some((event) => event.kind === "sessions-changed")).toBe(false)

    listed.resolve(CHOICES)
    await settle()

    expect(harness.driverEvents).toContainEqual({
      kind: "sessions-changed",
      sessions: CHOICES,
      current: undefined,
    })
    expect(harness.calls).not.toContain("refreshSessions")
  })

  it("起こし直しでは読み直す", async () => {
    const harness = createHarness()
    const launch = createSessionLaunch(harness.ports)
    const request: SessionLaunchRequest = {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    }

    await launch(harness.receive, harness.receiveRestored, request)
    await launch(harness.receive, harness.receiveRestored, request)
    await settle()

    expect(harness.calls.filter((call) => call === "refreshSessions")).toHaveLength(1)
  })

  it("起動1回で transcript の一覧の読みは1回だけ走る", async () => {
    let reads = 0
    const catalog = createSessionCatalog({
      read: () => {
        reads += 1
        return Promise.resolve([])
      },
      now: () => 1_000,
      cwd: "/work/fictional",
      ...pinlessCatalogPorts(),
    })
    const harness = createHarness({
      listSessions: (pack, chat) =>
        catalog.listChoices(sessionTag(pack.name, chat, checkedSessionSlot(1))),
      refreshSessions: () => catalog.refresh(),
    })

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    await settle()

    expect(reads).toBe(1)
  })

  it("読み直した一覧を採らなかったときは、切り替え先の一覧を流し直さない", async () => {
    const harness = createHarness({ refreshSessions: () => Promise.resolve("kept") })

    const launch = createSessionLaunch(harness.ports)
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: { by: "new" },
    })
    await settle()
    harness.driverEvents.length = 0
    await launch(harness.receive, harness.receiveRestored, {
      selection: { by: "current" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    expect(harness.driverEvents.filter((event) => event.kind === "sessions-changed")).toHaveLength(
      1,
    )
  })

  it.each<
    [
      string,
      SessionLaunchRequest["resume"],
      Partial<SessionLaunchPorts<Pack>>,
      readonly SessionEvent["kind"][],
    ]
  >([
    ["続きから起こした", PREVIOUS_WORK, {}, ["utterance"]],
    ["新規で起こした", { by: "new" }, {}, []],
    [
      "履歴が読めなかった",
      PREVIOUS_WORK,
      { restoreEvents: () => Promise.reject(new Error("架空の読み取り失敗")) },
      [],
    ],
  ])(
    "駆動を起こす関数に渡す restored は、%s代の流し終えた履歴で解ける",
    async (_, resume, overrides, kinds) => {
      let restored: Promise<readonly RestoredEvent[]> = Promise.resolve([])
      const harness = createHarness({
        ...overrides,
        startDriver: (_seed, _onEvent, given) => {
          restored = given
          return createStubDriver().driver
        },
      })

      await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
        selection: { by: "initial" },
        chat: false,
        resume,
      })

      expect((await restored).map(({ event }) => event.kind)).toEqual(kinds)
    },
  )

  it("復元は別の口（onRestoredEvents）へまとめて1回で流れ、駆動のイベントと区別できる", async () => {
    const harness = createHarness({
      restoreEvents: () =>
        Promise.resolve(
          knownRestored([
            { kind: "utterance", text: "架空のターンの本文その1" },
            { kind: "utterance", text: "架空のターンの本文その2" },
          ]),
        ),
    })

    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()

    // 起動そのものが流す `character-changed` / `chat-mode-changed` は onEvent 側だけに乗る。
    expect(harness.driverEvents.map((event) => event.kind)).toEqual([
      "character-changed",
      "items-changed",
      "chat-mode-changed",
      "session-default-changed",
      "background-models-changed",
      "speaking-pace-changed",
      "gear-preferences-changed",
      "sessions-changed",
    ])
    // restoreEvents が組み直した履歴は onRestoredEvents 側だけに、1回で乗る。
    expect(harness.restoredDeliveries.map((events) => events.map((event) => event.kind))).toEqual([
      ["utterance", "utterance"],
    ])
    // 両方を混ぜた時系列は今までどおり（画面の見え方・順序は変わらない）。
    expect(harness.events.map((event) => event.kind)).toEqual([
      "character-changed",
      "items-changed",
      "chat-mode-changed",
      "session-default-changed",
      "background-models-changed",
      "speaking-pace-changed",
      "gear-preferences-changed",
      "sessions-changed",
      "utterance",
      "utterance",
    ])
  })
})

describe("createSessionLaunch の印が付いたときの流し直し", () => {
  const MARKED = checkedSessionId("fresh-session")

  /** 続きから起こした代のセッションに印が付いたことにし、そのあと流れたイベントを返す。 */
  async function launchThenMark(
    note: SessionMarkNote,
    relisted: readonly SessionChoice[],
  ): Promise<{ readonly noted: readonly string[]; readonly after: readonly SessionEvent[] }> {
    const noted: string[] = []
    let listed: readonly SessionChoice[] = CHOICES
    let markSession: (sessionId: SessionId) => void = () => {}
    const harness = createHarness({
      listSessions: () => Promise.resolve(listed),
      noteSessionMarked: (sessionId, pack, chat) => {
        noted.push(`${sessionId}:${pack.name}:${modeOf(chat)}`)
        return Promise.resolve(note)
      },
      startDriver: (_seed, _onEvent, _restored, onSessionMarked) => {
        markSession = onSessionMarked
        return createStubDriver().driver
      },
    })
    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: true,
      resume: PREVIOUS_WORK,
    })
    await settle()
    const before = harness.driverEvents.length

    listed = relisted
    markSession(MARKED)
    await settle()

    return { noted, after: harness.driverEvents.slice(before) }
  }

  it("新しい行が一覧に載ったときは、その代のパック・モードの一覧を current 無しで流し直す", async () => {
    const relisted = [{ ...CHOICES[0], sessionId: MARKED }, ...CHOICES]

    const { noted, after } = await launchThenMark("listed", relisted)

    expect(noted).toEqual(["fresh-session:tsukumo-spirit:chat"])
    expect(after).toEqual([{ kind: "sessions-changed", sessions: relisted }])
    expect(after[0]).not.toHaveProperty("current")
  })

  it("もう載っていた行の印では流し直さない", async () => {
    const { after } = await launchThenMark("known", CHOICES)

    expect(after).toEqual([])
  })
})

describe("createSessionLaunch の題を書けたときの流し直し", () => {
  it("題を一覧へ重ねてから、その代の一覧を current 無しで流し直す", async () => {
    const TITLED = checkedSessionId("prev-work-session")
    const noted: string[] = []
    let listed: readonly SessionChoice[] = CHOICES
    let titleSession: (sessionId: SessionId, title: string) => void = () => {}
    const harness = createHarness({
      listSessions: () => Promise.resolve(listed),
      noteSessionTitled: (sessionId, title) => {
        noted.push(`${sessionId}:${title}`)
        listed = [{ ...CHOICES[1], heading: title }]
      },
      startDriver: (_seed, _onEvent, _restored, _onSessionMarked, onSessionTitled) => {
        titleSession = onSessionTitled
        return createStubDriver().driver
      },
    })
    await createSessionLaunch(harness.ports)(harness.receive, harness.receiveRestored, {
      selection: { by: "initial" },
      chat: false,
      resume: PREVIOUS_WORK,
    })
    await settle()
    const before = harness.driverEvents.length

    titleSession(TITLED, "架空の Claude の題")
    await settle()

    const after = harness.driverEvents.slice(before)
    expect(noted).toEqual(["prev-work-session:架空の Claude の題"])
    expect(after).toEqual([{ kind: "sessions-changed", sessions: listed }])
    expect(after[0]).not.toHaveProperty("current")
  })
})
