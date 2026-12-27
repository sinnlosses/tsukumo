import { describe, expect, it } from "vitest"

import { CHAT_NUDGE_PROMPT } from "../../src/server/chat/core/chat-nudge.ts"
import type { OutgoingPrompt } from "../../src/server/session-driver/core/session-driver.ts"
import type { PromptRouting } from "../../src/shared/contract/session.ts"
import { FRAME_ERROR_REASON } from "../../src/shared/frame-error-reason.ts"
import type { PromptImage } from "../../src/shared/session-driver/prompt-image.ts"
import { BUILTIN_BACKGROUND_MODELS } from "../../src/shared/session/background-model.ts"
import { BUILTIN_GEAR_PREFERENCES } from "../../src/shared/session/gear-preference.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../src/shared/session/session-default.ts"
import { BUILTIN_SPEAKING_PACE } from "../../src/shared/session/speaking-pace.ts"
import { createCommandClient } from "../fixture/command-client.ts"
import {
  CHAT_MODE_EVENT,
  createFakeSession,
  createRecordingPorts,
  NO_DIARY_WRITER,
  REQUEST_EVENT,
  startRouter,
} from "../fixture/command-router.ts"
import { createStubDriver } from "../fixture/session-driver.ts"
import { checkedTaskId } from "../fixture/task-id.ts"

type RouterCommands = ReturnType<typeof startRouter>["commands"]

describe("createCommandRouter（session）", () => {
  // 帯のドロップダウンはセッション限り（`docs/architecture/screen-design.md`「設定の配置先」）。既定は書き換わらない。
  it("駆動へそのまま渡す5種は、駆動の口を順に1つずつ呼ぶ", async () => {
    const { commands, stub, remembered } = startRouter()

    expect(await commands.session.prompt({ text: "架空の依頼", images: [] })).toEqual({
      ok: true,
    })
    expect(await commands.session.interrupt()).toEqual({ ok: true })
    expect(await commands.session.setModel({ model: "sonnet" })).toEqual({ ok: true })
    expect(await commands.session.setEffort({ effort: "high" })).toEqual({ ok: true })
    expect(await commands.session.setPermissionMode({ mode: "plan" })).toEqual({ ok: true })

    expect(stub.calls).toEqual([
      "prompt:request:架空の依頼",
      "interrupt",
      "setModel:sonnet",
      "setEffort:high",
      "setPermissionMode:plan",
    ])
    expect(remembered).toEqual([])
  })

  it("バックグラウンドタスクが残っていて送り方が許すときだけ、仕事の言葉を補足メッセージとして駆動へ渡す", async () => {
    const { commands, stub, observe } = startRouter()
    const prompt = (text: string, routing: PromptRouting) =>
      commands.session.prompt({ text, images: [], routing })

    await prompt("架空のバックグラウンドの無い問い", "aside-while-working")
    observe({
      kind: "background-tasks-changed",
      tasks: [
        { taskId: checkedTaskId("fictional-task"), kind: "agent", description: "架空の委譲" },
      ],
    })
    await prompt("架空の委譲中の問い", "aside-while-working")
    await prompt("架空の新しい依頼", "new-request")
    observe({ kind: "chat-mode-changed", chat: true })
    await prompt("架空の雑談の一言", "aside-while-working")

    expect(stub.calls).toEqual([
      "prompt:request:架空のバックグラウンドの無い問い",
      "prompt:aside:架空の委譲中の問い",
      "prompt:request:架空の新しい依頼",
      "prompt:request:架空の雑談の一言",
    ])
  })

  it("メインのターンが走っているあいだは、仕事の言葉を補足メッセージにし、雑談では依頼にする", async () => {
    const { commands, stub, observe } = startRouter()
    const prompt = (text: string, routing: PromptRouting) =>
      commands.session.prompt({ text, images: [], routing })

    observe(REQUEST_EVENT)
    await prompt("架空の作業中の問い", "aside-while-working")
    await prompt("架空の作業中の新しい依頼", "new-request")
    observe({ kind: "chat-mode-changed", chat: true })
    await prompt("架空の雑談の一言", "aside-while-working")

    expect(stub.calls).toEqual([
      "prompt:aside:架空の作業中の問い",
      "prompt:request:架空の作業中の新しい依頼",
      "prompt:request:架空の雑談の一言",
    ])
  })

  it("送り方 ask は、待ち・委譲中のどちらでも補足メッセージにし、雑談では依頼にする", async () => {
    const { commands, stub, observe } = startRouter()
    const target = {
      label: { component: "架空の表" },
      key: { reportToolUseId: "toolu_fictional", componentId: "c1" },
    }
    const ask = (text: string) =>
      commands.session.prompt({ text, images: [], routing: "ask", target })

    await ask("架空の待ちの問い")
    observe({
      kind: "background-tasks-changed",
      tasks: [
        { taskId: checkedTaskId("fictional-task"), kind: "agent", description: "架空の委譲" },
      ],
    })
    await ask("架空の委譲中の問い")
    observe({ kind: "chat-mode-changed", chat: true })
    await ask("架空の雑談の問い")

    expect(stub.calls).toEqual([
      "prompt:aside:架空の待ちの問い",
      "prompt:aside:架空の委譲中の問い",
      "prompt:request:架空の雑談の問い",
    ])
  })

  it("終わった会話への依頼は、定型文の理由で受け付けず駆動へ登録しない", async () => {
    const { commands, stub } = startRouter()
    stub.ended = true

    expect(await commands.session.prompt({ text: "架空の依頼", images: [] })).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.sessionEnded,
    })
    expect(stub.calls).toEqual([])
  })

  it("解決済みの答え待ちは、定型文の理由で受け付けない", async () => {
    const { commands, stub } = startRouter()
    stub.answerable = false

    expect(await commands.session.answer({ id: "toolu_gone", answer: { kind: "allow" } })).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.unresolvedAnswer,
    })
  })

  it("駆動が例外を投げても定型文の理由を返し、常駐プロセスは落ちない", async () => {
    const stub = createStubDriver()
    const fake = createFakeSession({
      ...stub,
      driver: { ...stub.driver, interrupt: () => Promise.reject(new Error("架空の駆動エラー")) },
    })
    const { ports } = createRecordingPorts(
      "written",
      () => Promise.resolve(undefined),
      NO_DIARY_WRITER,
    )
    const commands = createCommandClient(ports, fake.session)

    expect(await commands.session.interrupt()).toEqual({
      ok: false,
      reason: FRAME_ERROR_REASON.driverFailed,
    })

    // 落ちていないので、次のコマンドも受け付ける。
    expect(await commands.session.prompt({ text: "架空の依頼", images: [] })).toEqual({ ok: true })
  })

  it("prompt の原寸を格納先に置いて振った id を駆動へ渡し（格納先から同じ原寸が引ける）、文書は格納先を通さずそのまま渡す", async () => {
    const prompted: OutgoingPrompt[] = []
    const stub = createStubDriver()
    const fake = createFakeSession({
      ...stub,
      driver: {
        ...stub.driver,
        prompt: (sent: OutgoingPrompt) => {
          prompted.push(sent)
        },
      },
    })
    const { ports } = createRecordingPorts(
      "written",
      () => Promise.resolve(undefined),
      NO_DIARY_WRITER,
    )
    const commands = createCommandClient(ports, fake.session)
    // 原寸は手で組んだ架空の data URL（実物の画像は使わない）。
    const image: PromptImage = {
      full: `data:image/png;base64,${"A".repeat(4096)}`,
      thumbnail: "data:image/png;base64,A",
    }

    const document = { format: "text", name: "架空のメモ.md", text: "架空のメモ" } as const

    await commands.session.prompt({ text: "架空の依頼", images: [image], documents: [document] })

    const [shelved] = prompted[0]?.images ?? []
    expect(shelved?.full).toBe(image.full)
    expect(ports.session.promptImageShelf.find(shelved?.id ?? "")).toBe(image.full)
    expect(prompted[0]?.documents).toEqual([document])
  })

  it("ターン進行中の session.setEffort は session.setModel と同じく起こし直さず、駆動へそのまま渡す", async () => {
    const { commands, stub, restarts, observe } = startRouter()

    expect(await commands.session.prompt({ text: "架空の依頼", images: [] })).toEqual({
      ok: true,
    })
    observe(REQUEST_EVENT)

    expect(await commands.session.setEffort({ effort: "xhigh" })).toEqual({ ok: true })
    expect(restarts).toEqual([])
    expect(stub.calls).toContain("setEffort:xhigh")
  })

  it("session.setSessionDefault は変えた欄だけを覚えさせ、覚えた組を姿に載せて配る", async () => {
    const { commands, remembered, emitted } = startRouter()

    const result = await commands.session.setSessionDefault({ model: "sonnet" })

    expect(result).toEqual({ ok: true })
    expect(remembered).toEqual([{ model: "sonnet" }])
    expect(emitted).toEqual([
      {
        kind: "session-default-changed",
        sessionDefault: { ...BUILTIN_SESSION_DEFAULT, model: "sonnet" },
      },
    ])
  })

  it("session.refreshRememberedDefaults は、読み直した3組のうち状態と違う組だけを配り、2回目は何も配らない", async () => {
    const { commands, emitted, answerRememberedDefaultsWith, stub } = startRouter()
    answerRememberedDefaultsWith({
      sessionDefault: { ...BUILTIN_SESSION_DEFAULT, model: "sonnet" },
      backgroundModels: BUILTIN_BACKGROUND_MODELS,
      speakingPace: { ...BUILTIN_SPEAKING_PACE, waitingLine: "off" },
    })

    expect(await commands.session.refreshRememberedDefaults()).toEqual({ ok: true })
    expect(await commands.session.refreshRememberedDefaults()).toEqual({ ok: true })

    expect(emitted).toEqual([
      {
        kind: "session-default-changed",
        sessionDefault: { ...BUILTIN_SESSION_DEFAULT, model: "sonnet" },
      },
      {
        kind: "speaking-pace-changed",
        speakingPace: { ...BUILTIN_SPEAKING_PACE, waitingLine: "off" },
        scope: "remembered",
      },
    ])
    expect(stub.calls).toEqual([])
  })

  it("session.refreshRememberedDefaults は、読んだ3組が状態と同じなら何も配らない", async () => {
    const { commands, emitted } = startRouter()

    expect(await commands.session.refreshRememberedDefaults()).toEqual({ ok: true })

    expect(emitted).toEqual([])
  })

  it("session.setGearPreference を1欄覚えさせ、5欄を運ぶイベントを配る（駆動には触らない）", async () => {
    const { commands, emitted, stub } = startRouter()

    const result = await commands.session.setGearPreference({
      field: "revealSpeed",
      value: "fast",
    })

    expect(result).toEqual({ ok: true })
    expect(emitted).toEqual([
      {
        kind: "gear-preferences-changed",
        gearPreferences: { ...BUILTIN_GEAR_PREFERENCES, revealSpeed: "fast" },
      },
    ])
    expect(stub.calls).toEqual([])
  })

  it.each([
    [
      "setSessionDefault",
      (commands: RouterCommands) =>
        commands.session.setSessionDefault({
          model: "sonnet",
          effort: "high",
          permissionMode: "plan",
          figurePreference: "text",
        }),
      FRAME_ERROR_REASON.sessionDefaultFailed,
    ],
    [
      "setBackgroundModels",
      (commands: RouterCommands) =>
        commands.session.setBackgroundModels({
          ...BUILTIN_BACKGROUND_MODELS,
          recommendation: "opus",
        }),
      FRAME_ERROR_REASON.backgroundModelsFailed,
    ],
    [
      "setSpeakingPace",
      (commands: RouterCommands) =>
        commands.session.setSpeakingPace({ waitingLine: "off", progressNudge: "10m" }),
      FRAME_ERROR_REASON.speakingPaceFailed,
    ],
    [
      "setGearPreference",
      (commands: RouterCommands) =>
        commands.session.setGearPreference({ field: "revealSpeed", value: "fast" }),
      FRAME_ERROR_REASON.gearPreferenceFailed,
    ],
  ] as const)(
    "session.%s は覚えられなければ断り、イベントを配らない",
    async (_procedure, send, reason) => {
      const { commands, emitted } = startRouter("rejected")

      expect(await send(commands)).toEqual({ ok: false, reason })
      expect(emitted).toEqual([])
    },
  )

  describe("キャラクターから話しかけてもらう（nudge）", () => {
    it("雑談モードなら、記録に残さない口へ core が持つ文面を渡す（依頼としては送らない）", async () => {
      const { commands, stub, observe } = startRouter()
      observe(CHAT_MODE_EVENT)

      expect(await commands.session.nudge()).toEqual({ ok: true })

      // 渡るのは `promptWithoutRecord`（記録に残さない口）だけで、`prompt` は呼ばれない
      // ——ログにも記録にも会話のアーカイブにも残らない（docs/architecture/screen-design.md「雑談モードの画面」）。
      expect(stub.calls).toEqual([`promptWithoutRecord:${CHAT_NUDGE_PROMPT}`])
    })

    it("終わった会話には送らない", async () => {
      const { commands, stub, observe } = startRouter()
      observe(CHAT_MODE_EVENT)
      stub.ended = true

      expect(await commands.session.nudge()).toEqual({
        ok: false,
        reason: FRAME_ERROR_REASON.sessionEnded,
      })
      expect(stub.calls).toEqual([])
    })

    it("仕事のモードでは受け付けない（メインビューにキャラクター発のターンを混ぜない）", async () => {
      const { commands, stub } = startRouter()

      expect(await commands.session.nudge()).toEqual({
        ok: false,
        reason: FRAME_ERROR_REASON.nudgeOutsideChat,
      })
      expect(stub.calls).toEqual([])
    })

    it("ターン進行中は受け付けない（画面のボタンと同じ条件をサーバでも見る）", async () => {
      const { commands, stub, observe } = startRouter()
      observe(CHAT_MODE_EVENT)
      observe(REQUEST_EVENT)

      expect(await commands.session.nudge()).toEqual({
        ok: false,
        reason: FRAME_ERROR_REASON.nudgeDuringTurn,
      })
      expect(stub.calls).toEqual([])
    })
  })
})
