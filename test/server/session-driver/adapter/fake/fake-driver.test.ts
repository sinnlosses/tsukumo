import { pick } from "remeda"
import { describe, expect, it, vi } from "vitest"

import { fakeLauncher } from "../../../../../src/server/session-driver/adapter/fake/fake-driver.ts"
import { createHibernatingDriver } from "../../../../../src/server/session-driver/core/hibernation.ts"
import type { AwakeDriver } from "../../../../../src/server/session-driver/core/session-driver.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../../../src/shared/session/session-default.ts"
import {
  type SessionEvent,
  sessionEventSchema,
} from "../../../../../src/shared/session/session-event.ts"
import {
  collect,
  confirmedAtTurnStart,
  FAKE_SESSION,
  launchFake,
  sessionOfOnly,
  STARTUP_EVENTS,
  startOnScene,
  startWithoutScene,
  tick,
} from "../../../../fixture/fake-driver.ts"
import { reportEvent } from "../../../../fixture/report-event.ts"
import { outgoingPrompt } from "../../../../fixture/session-driver.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

describe("fakeLauncher", () => {
  it.each([
    ["場面を名指ししない", undefined],
    ["疑似セッションに無い名前を名指しする", "無い場面"],
  ])(
    "起こした直後にプラン（docs/glossary.md「プラン」）を流し、続けて opening の場面だけを流す（%s）",
    async (_, scene) => {
      const sink = collect()
      const driver =
        scene === undefined
          ? startWithoutScene(FAKE_SESSION, sink.onEvent)
          : startOnScene(FAKE_SESSION, sink.onEvent, scene, undefined)
      await tick()
      void driver.close()

      expect(sink.events).toEqual(STARTUP_EVENTS)
    },
  )

  it("セッションの中身は疑似セッションに書いたものを返し、無いIDは「読めない」", async () => {
    const driver = startWithoutScene(FAKE_SESSION, () => {})

    expect(await driver.readSessionDigest(checkedSessionId("fake-other"))).toEqual(
      FAKE_SESSION.sessionDigests["fake-other"],
    )
    expect(await driver.readSessionDigest(checkedSessionId("fake-missing"))).toEqual({
      kind: "unavailable",
    })
    void driver.close()
  })

  it.each([
    [
      "prompt で request を流してから、次の場面を流す",
      (driver: AwakeDriver) => driver.prompt(outgoingPrompt("架空の依頼"), "request"),
      requestEvent(),
    ],
    [
      // 送った文面はどのイベントにも乗らない（docs/architecture/screen-design.md「雑談モードの画面」）。
      "promptWithoutRecord は request を流さず、turn-started だけを流して次の場面へ進む",
      (driver: AwakeDriver) => driver.promptWithoutRecord("架空の合図"),
      { kind: "turn-started" },
    ],
  ] as const)("%s", async (_, send, head) => {
    const sink = collect()
    const driver = startWithoutScene(FAKE_SESSION, sink.onEvent)
    await tick()
    send(driver)
    await tick()
    void driver.close()

    expect(sink.events.slice(STARTUP_EVENTS.length)).toEqual([
      head,
      ...confirmedAtTurnStart(),
      { kind: "utterance", text: "架空の本文" },
      { kind: "turn-finished", outcome: { kind: "completed" } },
      // ターンが終わったので、いま効いている effort を見届けたことになる（13.9「動き方の操作子」）。
      { kind: "setting-confirmed", setting: "effort", value: BUILTIN_SESSION_DEFAULT.effort },
    ])
  })

  it("切り替えを受け付けたあと、次のターンの頭で切り替えた値を見届ける", async () => {
    const sink = collect()
    const driver = startWithoutScene(FAKE_SESSION, sink.onEvent)
    await tick()
    await driver.setPermissionMode("plan")
    await driver.setEffort("xhigh")
    expect(sink.events).toContainEqual({ kind: "permission-mode-changed", mode: "plan" })
    expect(sink.events.at(-1)).toEqual({ kind: "effort-changed", effort: "xhigh" })
    expect(sink.events.some((event) => event.kind === "setting-confirmed")).toBe(false)

    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    await tick()
    void driver.close()

    expect(sink.events).toContainEqual({
      kind: "setting-confirmed",
      setting: "permissionMode",
      value: "plan",
    })
    expect(sink.events).toContainEqual({
      kind: "setting-confirmed",
      setting: "effort",
      value: "xhigh",
    })
  })

  it("待ちのときに指した所つきの補足メッセージを渡すと、aside が target を持って流れ、ターンは差し戻されずに閉じる", async () => {
    const sink = collect()
    const driver = startWithoutScene(FAKE_SESSION, sink.onEvent)
    await tick()
    const target = {
      label: { component: "架空の部品", row: "架空の行" },
      key: { reportToolUseId: "架空の呼び出し", componentId: "架空の部品ID", rowIndex: 2 },
    }

    driver.prompt(outgoingPrompt("架空の問い"), "aside", target)
    await tick()
    void driver.close()

    expect(sink.events).toContainEqual({
      kind: "aside",
      text: "架空の問い",
      images: [],
      documents: [],
      target,
    })
    expect(sink.events.some((event) => event.kind === "request")).toBe(false)
    expect(sink.events.some((event) => event.kind === "report-rejected")).toBe(false)
    expect(sink.events).toContainEqual({ kind: "turn-finished", outcome: { kind: "completed" } })
  })

  it("文書を添えた依頼の request は、文書の種類・名前・大きさだけを持ち、中身を持たない", async () => {
    const sink = collect()
    const driver = startWithoutScene(FAKE_SESSION, sink.onEvent)
    await tick()
    // `%PDF-1.7` の8バイトだけの架空の PDF と、UTF-8 で 24 バイトの架空のテキスト。
    const pdfBase64 = "JVBERi0xLjc="
    const text = "架空の本文の中身"

    driver.prompt(
      {
        text: "架空の依頼",
        images: [],
        documents: [
          {
            format: "pdf",
            name: "架空の資料.pdf",
            data: `data:application/pdf;base64,${pdfBase64}`,
          },
          { format: "text", name: "架空のメモ.md", text },
        ],
      },
      "request",
    )
    await tick()
    void driver.close()

    expect(sink.events).toContainEqual({
      kind: "request",
      text: "架空の依頼",
      images: [],
      documents: [
        { format: "pdf", name: "架空の資料.pdf", bytes: 8 },
        { format: "text", name: "架空のメモ.md", bytes: 24 },
      ],
    })
    const recorded = JSON.stringify(sink.events)
    expect(recorded.includes(pdfBase64) || recorded.includes(text)).toBe(false)
  })

  it("切り替えで流す session-info は、場面が流したスキルとエージェントの名前と作業ディレクトリを保つ", async () => {
    const sink = collect()
    const driver = startWithoutScene(
      {
        ...FAKE_SESSION,
        opening: [
          {
            afterMs: 0,
            waitForAnswer: false,
            event: {
              kind: "session-info",
              sessionId: checkedSessionId("fake-session"),
              model: undefined,
              permissionMode: undefined,
              cwd: "/架空/作業",
              slashCommands: [],
              terminalSlashCommands: [],
              skillNames: ["架空のスキル"],
              agentNames: ["架空のプラグイン:架空の役"],
            },
          },
        ],
      },
      sink.onEvent,
    )
    await tick()
    await driver.setModel("sonnet")
    void driver.close()

    const infos = sink.events.filter((event) => event.kind === "session-info")
    expect(infos).toHaveLength(2)
    for (const info of infos) {
      expect(info).toMatchObject({
        cwd: "/架空/作業",
        skillNames: ["架空のスキル"],
        agentNames: ["架空のプラグイン:架空の役"],
      })
    }
  })

  it("session-ended の手を流したあとは ended が真になる", async () => {
    const sink = collect()
    const driver = startWithoutScene(
      {
        ...FAKE_SESSION,
        turns: [
          {
            name: "架空の終了",
            resume: undefined,
            steps: [
              {
                afterMs: 0,
                waitForAnswer: false,
                event: { kind: "session-ended", reason: "架空の理由" },
              },
            ],
          },
        ],
      },
      sink.onEvent,
    )
    await tick()
    expect(driver.ended()).toBe(false)
    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    await tick()
    void driver.close()

    expect(driver.ended()).toBe(true)
  })

  it("opening と名指しの場面は、最初のビューが繋がるまで流さない（プランと effort の対応は先に流す）", async () => {
    const sink = collect()
    const viewer = Promise.withResolvers<void>()
    const driver = launchFake(
      {
        session: FAKE_SESSION,
        scene: "架空の場面2",
        sceneUntil: undefined,
        firstViewer: viewer.promise,
        expressions: [],
      },
      sink.onEvent,
    )
    await tick()
    const beforeViewer = sink.events.length
    viewer.resolve()
    await tick()
    void driver.close()

    expect(beforeViewer).toBe(3)
    expect(sink.events.slice(3)).toEqual([
      { kind: "speech", text: "架空の挨拶", expression: "default" },
      { kind: "utterance", text: "架空の本文2" },
    ])
  })

  it("scene で名指しした次の依頼は、その次の場面から続く（名指しした場面を繰り返さない）", async () => {
    const sink = collect()
    const driver = startOnScene(FAKE_SESSION, sink.onEvent, "架空の場面1", undefined)
    await tick()
    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    await tick()
    void driver.close()

    expect(sink.events.at(-1)).toEqual({ kind: "utterance", text: "架空の本文2" })
  })

  it("sceneUntil を渡すと、名指しした場面の手を先頭からその個数で止める（opening は流す）", async () => {
    const sink = collect()
    const driver = startOnScene(FAKE_SESSION, sink.onEvent, "架空の場面1", 1)
    await tick()
    void driver.close()

    expect(sink.events.slice(3)).toEqual([
      { kind: "speech", text: "架空の挨拶", expression: "default" },
      { kind: "utterance", text: "架空の本文" },
    ])
  })

  it("疑似セッションから登録された答え待ちに答えると、列から消える", async () => {
    const driver = startWithoutScene(
      sessionOfOnly(
        [
          {
            afterMs: 0,
            waitForAnswer: false,
            event: {
              kind: "pending-changed",
              pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {} }],
            },
          },
        ],
        [],
      ),
      () => {},
    )
    await tick()

    expect(driver.pending()).toHaveLength(1)
    expect(driver.answer("ask-2", { kind: "allow" })).toBe(false)
    expect(driver.answer("ask-1", { kind: "allow" })).toBe(true)
    expect(driver.pending()).toEqual([])
    void driver.close()
  })

  describe("waitForAnswer の手", () => {
    function startAskThenFollow(sink: ReturnType<typeof collect>): AwakeDriver {
      return startWithoutScene(
        sessionOfOnly(
          [
            {
              afterMs: 0,
              waitForAnswer: false,
              event: {
                kind: "pending-changed",
                pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {} }],
              },
            },
            {
              afterMs: 5,
              waitForAnswer: true,
              event: { kind: "utterance", text: "答えのあとの本文" },
            },
          ],
          [],
        ),
        sink.onEvent,
      )
    }

    it("答えが届くまで流さず、届いたら afterMs 後に流す", async () => {
      const sink = collect()
      const driver = startAskThenFollow(sink)
      await new Promise((resolve) => setTimeout(resolve, 60))

      expect(sink.events.some((event) => event.kind === "utterance")).toBe(false)

      driver.answer("ask-1", { kind: "allow" })
      expect(sink.events.some((event) => event.kind === "utterance")).toBe(false)
      await new Promise((resolve) => setTimeout(resolve, 60))

      expect(sink.events.at(-1)).toEqual({ kind: "utterance", text: "答えのあとの本文" })
      void driver.close()
    })

    it("答えを待っているあいだに close したら、答えが届いても流さない", async () => {
      const sink = collect()
      const driver = startAskThenFollow(sink)
      await tick()

      void driver.close()
      driver.answer("ask-1", { kind: "allow" })
      await new Promise((resolve) => setTimeout(resolve, 40))

      expect(sink.events.some((event) => event.kind === "utterance")).toBe(false)
    })
  })

  it("close したあとは疑似セッションの続きを流さない", async () => {
    const sink = collect()
    const driver = startWithoutScene(
      sessionOfOnly(
        [
          {
            afterMs: 50,
            waitForAnswer: false,
            event: { kind: "utterance", text: "遅れて来る本文" },
          },
        ],
        [],
      ),
      sink.onEvent,
    )
    void driver.close()
    await new Promise((resolve) => setTimeout(resolve, 80))

    // プランと effort の対応は opening のタイマーより先、`close` より前に同期で流れる
    // （起こしたことそのものの合図なので、`close` で止められるのは疑似セッションの続きだけ）。
    expect(sink.events).toEqual(STARTUP_EVENTS.slice(0, 3))
  })

  it("report は結果が届くまで預かり、差し戻された（isError の）ものは流さない（本物の駆動と同じ）", async () => {
    const report = (toolUseId: string) =>
      reportEvent({
        toolUseId,
        argumentChars: expect.objectContaining({ total: expect.any(Number) }),
      })
    const finished = (toolUseId: string, isError: boolean) =>
      ({
        kind: "tool-finished",
        toolUseId: checkedToolUseId(toolUseId),
        content: "架空の結果",
        isError,
      }) as const
    const sink = collect()
    const driver = startOnScene(
      sessionOfOnly(
        [],
        [
          {
            name: "架空の差し戻し",
            resume: undefined,
            steps: [
              { afterMs: 0, waitForAnswer: false, event: reportStep(report("fake-r1")) },
              { afterMs: 1, waitForAnswer: false, event: finished("fake-r1", true) },
              { afterMs: 2, waitForAnswer: false, event: reportStep(report("fake-r2")) },
              { afterMs: 3, waitForAnswer: false, event: finished("fake-r2", false) },
            ],
          },
        ],
      ),
      sink.onEvent,
      "架空の差し戻し",
      undefined,
    )
    // この場面だけ手が afterMs: 0, 1, 2, 3 の4段で、実時間の setTimeout を3回跨ぐ。決め打ちの
    // 時間で待つと、負荷でイベントループが混み合ったときに最後の手を取りこぼす
    // （driver.close() が残りの手のタイマーを捨てる）ので、最後の手が実際に届くまで待つ。
    await vi.waitFor(() => {
      expect(sink.events).toContainEqual(finished("fake-r2", false))
    })
    void driver.close()

    // 先頭3件は起こした直後の分（プラン・effort の対応・既定の effort。この疑似セッションは opening が空）。
    expect(sink.events.slice(3)).toEqual([
      finished("fake-r1", true),
      {
        kind: "report-rejected",
        reasons: ["tool-error"],
        argumentChars: expect.objectContaining({ total: expect.any(Number) }),
        inheritedFields: [],
        toolErrorFields: [],
        plainWordSpellings: [],
      },
      report("fake-r2"),
      finished("fake-r2", false),
    ])
  })

  it("report は本物と同じ検証を通してから流れ、締めの表情をキャラクターパックに合わせ、conclusion の無いものは流れない", async () => {
    // 疑似セッションの JSON は実行時に検証されないので、欄を省いた形を型の外から渡す。
    const partial = (event: object): SessionEvent => sessionEventSchema.parse(event)
    const sink = collect()
    const driver = launchFake(
      {
        session: sessionOfOnly(
          [],
          [
            {
              name: "架空の省略",
              resume: undefined,
              steps: [
                {
                  afterMs: 0,
                  waitForAnswer: false,
                  event: reportStep({
                    ...pick(reportEvent({ toolUseId: "fake-r1" }), ["kind", "toolUseId"]),
                    closing: { kind: "speech", text: "書けたよ", expression: "知らない表情" },
                  }),
                },
                {
                  afterMs: 1,
                  waitForAnswer: false,
                  event: partial(
                    pick(reportEvent({ toolUseId: "fake-r2" }), ["kind", "toolUseId"]),
                  ),
                },
                {
                  afterMs: 2,
                  waitForAnswer: false,
                  event: {
                    kind: "tool-finished",
                    toolUseId: checkedToolUseId("fake-r1"),
                    content: "ok",
                    isError: false,
                  },
                },
              ],
            },
          ],
        ),
        scene: "架空の省略",
        sceneUntil: undefined,
        firstViewer: Promise.resolve(),
        expressions: ["default"],
      },
      sink.onEvent,
    )
    await vi.waitFor(() => {
      expect(sink.events.map((event) => event.kind)).toContain("tool-finished")
    })
    void driver.close()

    expect(sink.events.filter((event) => event.kind === "report")).toEqual([
      reportEvent({
        toolUseId: "fake-r1",
        argumentChars: expect.objectContaining({ total: expect.any(Number) }),
        closing: { kind: "speech", text: "書けたよ", expression: "default" },
      }),
    ])
  })
})

/** 疑似セッションの `report` の手。`conclusion` は呼び出しの引数の形（配列）にする。 */
function reportStep(event: object): SessionEvent {
  return sessionEventSchema.parse({ ...event, conclusion: ["架空の結論"] })
}

const SETTINGS = pick(BUILTIN_SESSION_DEFAULT, ["model", "effort", "permissionMode"])

const OPENING_INFO: SessionEvent = {
  kind: "session-info",
  sessionId: checkedSessionId("fake-session"),
  model: undefined,
  permissionMode: undefined,
  cwd: "/架空/作業",
  slashCommands: [],
  terminalSlashCommands: [],
  skillNames: ["架空のスキル"],
  agentNames: ["架空のプラグイン:架空の役"],
}

describe("fake driver の休止", () => {
  it("休止で閉じた駆動の続きから起こすと opening を流さず、carried つきの session-info を渡した実行設定で流し、次の依頼は続きの場面から流す", async () => {
    const launch = fakeLauncher({
      session: {
        ...FAKE_SESSION,
        opening: [{ afterMs: 0, waitForAnswer: false, event: OPENING_INFO }],
      },
      scene: undefined,
      sceneUntil: undefined,
      firstViewer: Promise.resolve(),
      expressions: [],
    })
    const first = launch({ kind: "new" }, SETTINGS, () => {})
    await tick()
    first.prompt(outgoingPrompt("架空の依頼1"), "request")
    void first.close()

    const sink = collect()
    const second = launch(
      { kind: "new" },
      { model: "sonnet", effort: "high", permissionMode: "plan" },
      sink.onEvent,
    )
    await tick()

    expect(sink.events.map((event) => event.kind)).toEqual([
      "plan",
      "model-effort-support",
      "effort-changed",
      "session-info",
    ])
    expect(sink.events[2]).toEqual({ kind: "effort-changed", effort: "high" })
    expect(sink.events[3]).toMatchObject({
      model: "sonnet",
      permissionMode: "plan",
      cwd: "/架空/作業",
      skillNames: ["架空のスキル"],
      agentNames: ["架空のプラグイン:架空の役"],
    })

    second.prompt(outgoingPrompt("架空の依頼2"), "request")
    await tick()
    void second.close()

    expect(sink.events).toContainEqual({ kind: "utterance", text: "架空の本文2" })
    expect(sink.events).not.toContainEqual({ kind: "utterance", text: "架空の本文" })
  })

  it("最初のビューが繋がる前に閉じた駆動の続きから起こすと、最初のビューを待って opening を流す", async () => {
    const viewer = Promise.withResolvers<void>()
    const launch = fakeLauncher({
      session: FAKE_SESSION,
      scene: undefined,
      sceneUntil: undefined,
      firstViewer: viewer.promise,
      expressions: [],
    })
    void launch({ kind: "new" }, SETTINGS, () => {}).close()
    const sink = collect()
    const again = launch({ kind: "new" }, SETTINGS, sink.onEvent)
    viewer.resolve()
    await tick()
    void again.close()

    expect(sink.events).toEqual(STARTUP_EVENTS)
  })

  it("休止のラッパーに包むと、休止のあとの依頼が次の場面から流れ、休止中の setModel が起こし直した駆動へ渡る", async () => {
    const sink = collect()
    const driver = createHibernatingDriver({
      launch: fakeLauncher({
        session: {
          ...FAKE_SESSION,
          opening: [{ afterMs: 0, waitForAnswer: false, event: OPENING_INFO }],
        },
        scene: undefined,
        sceneUntil: undefined,
        firstViewer: Promise.resolve(),
        expressions: [],
      }),
      start: { kind: "new" },
      begins: "awake",
      settings: SETTINGS,
      onEvent: sink.onEvent,
      now: () => 0,
      diagnose: () => {},
    })
    await tick()
    driver.prompt(outgoingPrompt("架空の依頼1"), "request")
    await tick()
    driver.hibernate({})
    await driver.setModel("sonnet")
    const beforeWake = sink.events.length
    driver.prompt(outgoingPrompt("架空の依頼2"), "request")
    await tick()
    void driver.close()

    const woken = sink.events.slice(beforeWake)
    expect(woken.some((event) => event.kind === "speech")).toBe(false)
    expect(woken).toContainEqual({ kind: "utterance", text: "架空の本文2" })
    expect(woken).toContainEqual({ kind: "setting-confirmed", setting: "model", value: "sonnet" })
    expect(woken.find((event) => event.kind === "session-info")).toMatchObject({
      model: "sonnet",
      skillNames: ["架空のスキル"],
    })
  })
})
