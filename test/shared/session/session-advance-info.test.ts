import { describe, expect, it } from "vitest"

import { BUILTIN_BACKGROUND_MODELS } from "../../../src/shared/session/background-model.ts"
import { BUILTIN_GEAR_PREFERENCES } from "../../../src/shared/session/gear-preference.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../src/shared/session/session-default.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import {
  characterChangedEvent,
  characterInfo,
  characterPackEntry,
} from "../../fixture/character.ts"
import { sessionInfoEvent } from "../../fixture/session-event.ts"
import { checkedSessionId } from "../../fixture/session-id.ts"
import { apply, runningSession } from "../../fixture/session-state.ts"

const info = sessionInfoEvent

describe("applySessionEvent", () => {
  it("知らない許可モードの init は unknown のまま running に運ぶ", () => {
    const view = apply(info({ permissionMode: { kind: "unknown", raw: "dontAsk" } }))

    expect(runningSession(view).permissionMode).toEqual({ kind: "unknown", raw: "dontAsk" })
  })

  it("init のたびにセッション情報・スキルとエージェントの名前を上書きする（端末専用コマンドは候補から除く）", () => {
    const view = apply(
      info({
        permissionMode: "auto",
        slashCommands: ["clear"],
        skillNames: ["fable-review", "tsukumo-workflow:next-task"],
        agentNames: ["fable-acceptor"],
      }),
      info({
        permissionMode: "default",
        slashCommands: ["clear", "model", "doctor"],
        terminalSlashCommands: ["doctor"],
        skillNames: ["tsukumo-workflow:next-task"],
        agentNames: ["tsukumo-workflow:acceptor"],
      }),
    )

    expect(runningSession(view).permissionMode).toBe("default")
    expect(view.slashCommands).toEqual(["clear", "model"])
    expect(view.skillNames).toEqual(["tsukumo-workflow:next-task"])
    expect(view.agentNames).toEqual(["tsukumo-workflow:acceptor"])
  })

  it("init のたびに会話の作業ディレクトリを上書きする", () => {
    const view = apply(info({ cwd: "/架空/前" }), info({ cwd: "/架空/後" }))

    expect(view.cwd).toBe("/架空/後")
  })

  it.each([
    ["知っている別名（MODEL_ALIASES）のときだけ先回りでモデルを更新する", "haiku", "haiku"],
    [
      "知らない値（MODEL_ALIASES に無い）のときは state.model を変えない",
      "best",
      "claude-sonnet-5",
    ],
  ])("model-changed は%s", (_name, requested, expected) => {
    const view = apply(info({ model: "claude-sonnet-5", permissionMode: "auto" }), {
      kind: "model-changed",
      model: requested,
    })

    expect(view.model).toBe(expected)
  })

  // 実機で確かめた回帰: 1件も依頼を送っていない（`init` がまだ届いていない）うちにサイドバーで
  // モデルを切り替えると、駆動は切り替わっているのに表示だけ5秒ほどで古い値に戻っていた
  // （`model-changed` を `session.kind === "running"` のときだけ効かせていたときの不具合）。
  // `model` は `session` の外にあるので、`starting`/`identified` の間でも更新できる。
  it("model-changed は init より前（session が starting）でも効く", () => {
    expect(INITIAL_SESSION_STATE.session.kind).toBe("starting")

    const view = apply({ kind: "model-changed", model: "sonnet" })

    expect(view.session.kind).toBe("starting")
    expect(view.model).toBe("sonnet")
  })

  it("model-effort-support はモデルごとの effort の対応をそのまま置き換える", () => {
    expect(INITIAL_SESSION_STATE.modelEffortSupport).toEqual([])
    const models = [
      {
        model: "opus",
        resolvedModel: "claude-opus-5-5",
        supportsEffort: true,
        effortLevels: ["low", "medium", "high"],
      },
      { model: "haiku", resolvedModel: "haiku", supportsEffort: false, effortLevels: [] },
    ] as const

    const view = apply({ kind: "model-effort-support", models })

    expect(view.modelEffortSupport).toEqual(models)
  })

  it("effort-changed は読み取った effort をそのまま置き換える。届くまでは undefined", () => {
    expect(INITIAL_SESSION_STATE.effort).toBeUndefined()

    const view = apply(
      { kind: "effort-changed", effort: "low" },
      { kind: "effort-changed", effort: "high" },
    )

    expect(view.effort).toBe("high")
  })

  it("plan が届くまでは undefined、届いたらそのまま持つ（docs/glossary.md「プラン」）", () => {
    expect(INITIAL_SESSION_STATE.plan).toBeUndefined()

    const view = apply({ kind: "plan", plan: "max" })

    expect(view.plan).toBe("max")
  })

  // 回帰: `permissionMode` がまだ届かず `identified` のままでも、`model-changed` は
  // `model` だけを更新できる（`session` はそのまま）。実機で確かめたサイドバーのモデル切り替えが
  // 戻ってしまう不具合はこれが効いていなかったために起きた。
  it("model-changed は identified（permissionMode がまだ）でも model を更新し、session は動かさない", () => {
    const identified = apply(info({ sessionId: checkedSessionId("s-fictional-identified") }))
    expect(identified.session.kind).toBe("identified")

    const after = applySessionEvent(identified, { kind: "model-changed", model: "haiku" }, 0)

    expect(after.session).toEqual(identified.session)
    expect(after.model).toBe("haiku")
  })

  it("running で見届けた許可モードは、次の init を待たずに session の値になる", () => {
    const view = apply(
      info({ permissionMode: "auto" }),
      { kind: "permission-mode-changed", mode: "bypassPermissions" },
      { kind: "setting-confirmed", setting: "permissionMode", value: "bypassPermissions" },
    )

    expect(runningSession(view).permissionMode).toBe("bypassPermissions")
    expect(view.settingMarks.permissionMode).toEqual({
      kind: "confirmed",
      value: "bypassPermissions",
      at: 0,
    })
  })

  it("identified で見届けた許可モードは session を動かさない（許可モードを持つのは running だけ）", () => {
    const identified = apply(info({ sessionId: checkedSessionId("s-fictional-identified") }))

    const after = applySessionEvent(
      identified,
      { kind: "setting-confirmed", setting: "permissionMode", value: "bypassPermissions" },
      0,
    )

    expect(after.session).toEqual(identified.session)
  })

  it("speaking-pace-changed は、覚え直し（remembered）では起こしたときの待ちの一言の間を変えない", () => {
    const launched = applySessionEvent(
      INITIAL_SESSION_STATE,
      {
        kind: "speaking-pace-changed",
        speakingPace: { waitingLine: "1m", progressNudge: "3m" },
        scope: "launch",
      },
      0,
    )
    const after = applySessionEvent(
      launched,
      {
        kind: "speaking-pace-changed",
        speakingPace: { waitingLine: "5m", progressNudge: "10m" },
        scope: "remembered",
      },
      0,
    )

    expect(after.speakingPace).toEqual({
      remembered: { waitingLine: "5m", progressNudge: "10m" },
      launchedWaitingLine: "1m",
    })
  })

  it("gear-preferences-changed が届くまでは歯車の設定を持たず、届いたら5欄を丸ごと置き換える", () => {
    expect(INITIAL_SESSION_STATE.gearPreferences).toBeUndefined()
    const gearPreferences = { ...BUILTIN_GEAR_PREFERENCES, motionPreference: "reduce" } as const

    const after = applySessionEvent(
      INITIAL_SESSION_STATE,
      { kind: "gear-preferences-changed", gearPreferences },
      0,
    )

    expect(after.gearPreferences).toEqual(gearPreferences)
  })

  it("project-settings-skipped が届くまでは立てず、届いたらプロジェクトの設定を読まなかった印を立てる", () => {
    expect(INITIAL_SESSION_STATE.projectSettingsSkipped).toBe(false)
    expect(apply({ kind: "project-settings-skipped" }).projectSettingsSkipped).toBe(true)
  })

  it("character-changed はパックの一覧を分けて持ち、残りをキャラクターの姿にする", () => {
    const after = apply(characterChangedEvent({ tagline: "架空の一言" }))

    expect(after.character).toEqual(characterInfo({ tagline: "架空の一言" }))
    expect(after.characterPacks).toEqual([characterPackEntry("fictional", "架空の精霊")])
  })

  it("session-default-changed と background-models-changed は、それぞれの欄を丸ごと置き換える", () => {
    const sessionDefault = { ...BUILTIN_SESSION_DEFAULT, model: "haiku" } as const
    const backgroundModels = { ...BUILTIN_BACKGROUND_MODELS, recommendation: "sonnet" } as const

    const after = apply(
      { kind: "session-default-changed", sessionDefault },
      { kind: "background-models-changed", backgroundModels },
    )

    expect(after.sessionDefault).toEqual(sessionDefault)
    expect(after.backgroundModels).toEqual(backgroundModels)
  })
})
