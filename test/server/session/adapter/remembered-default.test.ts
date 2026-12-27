import { chmodSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readRememberedBackgroundModels,
  readRememberedCharacter,
  readRememberedDefaults,
  readRememberedGearPreferences,
  readRememberedSessionDefault,
  readRememberedSpeakingPace,
  writeRememberedBackgroundModels,
  writeRememberedCharacter,
  writeRememberedGearPreference,
  writeRememberedSessionDefault,
  writeRememberedSpeakingPace,
} from "../../../../src/server/session/adapter/remembered-default.ts"
import { BUILTIN_BACKGROUND_MODELS } from "../../../../src/shared/session/background-model.ts"
import {
  BLUR_RANGE,
  BUILTIN_GEAR_PREFERENCES,
  hexColorSchema,
  HUB_LIST_WIDTH_RANGE,
} from "../../../../src/shared/session/gear-preference.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../../src/shared/session/session-default.ts"
import { BUILTIN_SPEAKING_PACE } from "../../../../src/shared/session/speaking-pace.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("remembered-default")

function statePath(): string {
  return join(dir(), "state.json")
}

describe("readRememberedCharacter", () => {
  it.each([
    ["ファイルが無い", undefined],
    ["JSON が壊れている", "{ 壊れた"],
    ["形が違う JSON（character が無い）", JSON.stringify({ other: "value" })],
  ])("%sときは undefined", (_label, content) => {
    if (content !== undefined) writeFileSync(statePath(), content)
    expect(readRememberedCharacter(statePath())).toBeUndefined()
  })
})

// 起動時の初期パックの決め方（一覧に無い名前は既定へ落ちる／`TSUKUMO_CHARACTER` が
// 覚えた値より優先される、など）は `selectInitialCharacterPack` の契約で、
// そちらが持ち主として検査する。
// ここで確かめるのは `readRememberedCharacter` 自身の読み取りまで（このファイル冒頭の describe）。

// 新しいセッションの既定（モデル・effort・許可モード・図の既定・本文の組み方。docs/architecture/screen-design.md「設定の配置先」）。
// 壊れた state.json でも起動を止めないので、読めないときは同梱の既定へ畳む。
describe("readRememberedSessionDefault", () => {
  const VALID = {
    model: "sonnet",
    effort: "high",
    permissionMode: "plan",
    figurePreference: "text",
    reportBodyForm: "slides",
  }

  it.each([
    ["ファイルが無い", undefined],
    ["JSON が壊れている", "{ 壊れた"],
    ["欄が無い", JSON.stringify({ character: "tsukumo-spirit" })],
  ])("%sときは5つとも同梱の既定に落ちる", (_label, content) => {
    if (content !== undefined) writeFileSync(statePath(), content)
    expect(readRememberedSessionDefault(statePath())).toEqual(BUILTIN_SESSION_DEFAULT)
  })

  it.each([
    ["知らないモデル名", { model: "no-such-model" }, "model"],
    ["「全部許す」", { permissionMode: "bypassPermissions" }, "permissionMode"],
    ["知らない figurePreference", { figurePreference: "no-such-preference" }, "figurePreference"],
    ["知らない effort", { effort: "no-such-effort" }, "effort"],
  ] as const)("%sときはその欄だけ同梱の既定に落ち、ほかの欄は読める", (_label, broken, field) => {
    writeFileSync(statePath(), JSON.stringify({ sessionDefault: { ...VALID, ...broken } }))
    expect(readRememberedSessionDefault(statePath())).toEqual({
      ...VALID,
      [field]: BUILTIN_SESSION_DEFAULT[field],
    })
  })

  it("既定の欄が壊れていても、覚えたキャラクターは読める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({ character: "tsukumo", sessionDefault: { model: "no-such-model" } }),
    )

    expect(readRememberedCharacter(statePath())).toBe("tsukumo")
    expect(readRememberedSessionDefault(statePath())).toEqual(BUILTIN_SESSION_DEFAULT)
  })

  it("effort の無い古い state.json でも、モデル・許可モードは読めて effort だけ同梱の既定に落ちる", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({ sessionDefault: { model: "sonnet", permissionMode: "plan" } }),
    )

    expect(readRememberedSessionDefault(statePath())).toEqual({
      model: "sonnet",
      effort: "medium",
      permissionMode: "plan",
      figurePreference: "chart",
      reportBodyForm: "sections",
    })
  })

  it("figurePreference の無い古い state.json でも、ほかの3つは読めて図の既定と本文の組み方が同梱の既定に落ちる", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        sessionDefault: { model: "sonnet", effort: "high", permissionMode: "plan" },
      }),
    )

    expect(readRememberedSessionDefault(statePath())).toEqual({
      model: "sonnet",
      effort: "high",
      permissionMode: "plan",
      figurePreference: "chart",
      reportBodyForm: "sections",
    })
  })

  it("全部の欄が書かれているときはその値を読める", () => {
    writeFileSync(statePath(), JSON.stringify({ sessionDefault: VALID }))
    expect(readRememberedSessionDefault(statePath())).toEqual(VALID)
  })
})

describe("writeRememberedSessionDefault", () => {
  // ディレクトリが無ければ作って書く／書き込み先が塞がっていても例外を投げず false を返すのは
  // `writeJsonFile` の契約。

  // 同じファイルを2つの口が書くので、片方の書き込みがもう片方を消さないことを見る
  // （書き込みはファイル丸ごとの置き換え。`writeRememberedSessionDefault`）。
  it("既定を書いても覚えたキャラクターは残り、キャラクターを覚え直しても既定は残る", () => {
    const wanted = {
      model: "sonnet",
      effort: "high",
      permissionMode: "plan",
      figurePreference: "text",
      reportBodyForm: "slides",
    } as const
    writeRememberedCharacter("tsukumo", statePath())
    writeRememberedSessionDefault(wanted, statePath())
    expect(readRememberedCharacter(statePath())).toBe("tsukumo")
    expect(readRememberedSessionDefault(statePath())).toEqual(wanted)

    writeRememberedCharacter("kagami", statePath())
    expect(readRememberedSessionDefault(statePath())).toEqual(wanted)
    expect(readRememberedCharacter(statePath())).toBe("kagami")
  })
})

describe("readRememberedBackgroundModels", () => {
  it.each([
    ["ファイルが無い", undefined],
    ["欄が無い", JSON.stringify({ character: "tsukumo" })],
  ])("%sときは4つとも同梱の既定", (_label, content) => {
    if (content !== undefined) writeFileSync(statePath(), content)
    expect(readRememberedBackgroundModels(statePath())).toEqual(BUILTIN_BACKGROUND_MODELS)
  })

  it("知らない値・欠けた役はその役だけ同梱の既定に落ち、ほかの役は読める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({ backgroundModels: { recommendation: "opus", welcomeGreeting: "gpt-9" } }),
    )
    expect(readRememberedBackgroundModels(statePath())).toEqual({
      ...BUILTIN_BACKGROUND_MODELS,
      recommendation: "opus",
    })
  })

  it("裏方のモデルの欄が壊れていても、キャラクターと新しいセッションの既定は読める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        character: "kagami",
        sessionDefault: {
          model: "sonnet",
          effort: "high",
          permissionMode: "plan",
          figurePreference: "text",
        },
        backgroundModels: "壊れた",
      }),
    )
    expect(readRememberedBackgroundModels(statePath())).toEqual(BUILTIN_BACKGROUND_MODELS)
    expect(readRememberedCharacter(statePath())).toBe("kagami")
    expect(readRememberedSessionDefault(statePath()).model).toBe("sonnet")
  })
})

describe("writeRememberedBackgroundModels", () => {
  it("書いた値を読め、覚えたキャラクターと既定は残る", () => {
    writeRememberedCharacter("tsukumo", statePath())
    writeRememberedSessionDefault(
      { model: "sonnet", effort: "high", permissionMode: "plan", figurePreference: "text" },
      statePath(),
    )
    writeRememberedBackgroundModels(
      { ...BUILTIN_BACKGROUND_MODELS, chatConsolidation: "sonnet" },
      statePath(),
    )

    expect(readRememberedBackgroundModels(statePath()).chatConsolidation).toBe("sonnet")
    expect(readRememberedCharacter(statePath())).toBe("tsukumo")
    expect(readRememberedSessionDefault(statePath()).model).toBe("sonnet")
  })

  it("キャラクターを覚え直しても裏方のモデルは残る", () => {
    writeRememberedBackgroundModels(
      { ...BUILTIN_BACKGROUND_MODELS, chatConsolidation: "sonnet" },
      statePath(),
    )
    writeRememberedCharacter("kagami", statePath())

    expect(readRememberedBackgroundModels(statePath()).chatConsolidation).toBe("sonnet")
  })
})

describe("readRememberedSpeakingPace", () => {
  it("ファイルが無いときは2分・5分", () => {
    expect(readRememberedSpeakingPace(statePath())).toEqual(BUILTIN_SPEAKING_PACE)
  })

  it("欄が無いときは2分・5分", () => {
    writeFileSync(statePath(), JSON.stringify({ character: "tsukumo" }))
    expect(readRememberedSpeakingPace(statePath())).toEqual({
      waitingLine: "2m",
      progressNudge: "5m",
    })
  })

  it("片方が知らない値ならその欄だけ既定に落ち、もう片方は読める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({ speakingPace: { waitingLine: "9m", progressNudge: "off" } }),
    )
    expect(readRememberedSpeakingPace(statePath())).toEqual({
      waitingLine: "2m",
      progressNudge: "off",
    })
  })

  it("欄が壊れていても、キャラクター・新しいセッションの既定・裏方のモデルは読める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        character: "kagami",
        sessionDefault: {
          model: "sonnet",
          effort: "high",
          permissionMode: "plan",
          figurePreference: "text",
        },
        backgroundModels: { recommendation: "opus" },
        speakingPace: "壊れた",
      }),
    )
    expect(readRememberedSpeakingPace(statePath())).toEqual(BUILTIN_SPEAKING_PACE)
    expect(readRememberedCharacter(statePath())).toBe("kagami")
    expect(readRememberedSessionDefault(statePath()).model).toBe("sonnet")
    expect(readRememberedBackgroundModels(statePath()).recommendation).toBe("opus")
  })
})

describe("writeRememberedSpeakingPace", () => {
  it("書いた値を読め、ほかの欄は消えない", () => {
    writeRememberedCharacter("tsukumo", statePath())
    writeRememberedBackgroundModels(
      { ...BUILTIN_BACKGROUND_MODELS, chatConsolidation: "sonnet" },
      statePath(),
    )
    writeRememberedSpeakingPace({ waitingLine: "off", progressNudge: "10m" }, statePath())

    expect(readRememberedSpeakingPace(statePath())).toEqual({
      waitingLine: "off",
      progressNudge: "10m",
    })
    expect(readRememberedCharacter(statePath())).toBe("tsukumo")
    expect(readRememberedBackgroundModels(statePath()).chatConsolidation).toBe("sonnet")
  })
})

describe("readRememberedDefaults", () => {
  it("3組を、組ごとの読みと同じ畳み方で1回に読む", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        sessionDefault: { model: "claude-next", effort: "high" },
        backgroundModels: { welcomeGreeting: "opus" },
        speakingPace: "壊れた",
      }),
    )

    expect(readRememberedDefaults(statePath())).toEqual({
      sessionDefault: { ...BUILTIN_SESSION_DEFAULT, effort: "high" },
      backgroundModels: { ...BUILTIN_BACKGROUND_MODELS, welcomeGreeting: "opus" },
      speakingPace: BUILTIN_SPEAKING_PACE,
    })
  })
})

describe("readRememberedGearPreferences", () => {
  it("ファイルが無いときは6欄とも同梱の既定で、stored は全部偽", () => {
    expect(readRememberedGearPreferences(statePath())).toEqual({
      values: BUILTIN_GEAR_PREFERENCES,
      stored: {
        appearanceColor: false,
        appearanceAdjust: false,
        revealSpeed: false,
        motionPreference: false,
        launchSkill: false,
        hubListWidth: false,
      },
    })
  })

  it("欠けた・壊れた・知らない値の欄だけ既定に畳まれて stored が偽になり、ほかの欄は読んだ値のまま", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        appearanceColor: "壊れた",
        appearanceAdjust: { veil: 0.8, blur: 12, fill: 60 },
        revealSpeed: "とても速い",
        motionPreference: "reduce",
      }),
    )
    expect(readRememberedGearPreferences(statePath())).toEqual({
      values: {
        appearanceColor: BUILTIN_GEAR_PREFERENCES.appearanceColor,
        appearanceAdjust: { veil: 0.8, blur: 12, fill: 60 },
        revealSpeed: BUILTIN_GEAR_PREFERENCES.revealSpeed,
        motionPreference: "reduce",
        launchSkill: BUILTIN_GEAR_PREFERENCES.launchSkill,
        hubListWidth: BUILTIN_GEAR_PREFERENCES.hubListWidth,
      },
      stored: {
        appearanceColor: false,
        appearanceAdjust: true,
        revealSpeed: false,
        motionPreference: true,
        launchSkill: false,
        hubListWidth: false,
      },
    })
  })

  it("欄の中は項ごとに畳み、範囲の外の数は範囲へ収める", () => {
    writeFileSync(
      statePath(),
      JSON.stringify({
        appearanceColor: { ground: "#112233", ink: "青" },
        appearanceAdjust: { blur: 99, fill: "濃い" },
      }),
    )
    const read = readRememberedGearPreferences(statePath())
    expect(read.values.appearanceColor).toEqual({ ground: "#112233" })
    expect(read.values.appearanceAdjust).toEqual({
      blur: BLUR_RANGE.max,
      fill: BUILTIN_GEAR_PREFERENCES.appearanceAdjust.fill,
    })
    expect(read.stored.appearanceColor).toBe(true)
    expect(read.stored.appearanceAdjust).toBe(true)
  })

  it("セッションのサイドバーの幅は範囲の外なら範囲へ収め、数でなければ既定の320pxへ畳む", () => {
    writeFileSync(statePath(), JSON.stringify({ hubListWidth: 9999 }))
    expect(readRememberedGearPreferences(statePath()).values.hubListWidth).toBe(
      HUB_LIST_WIDTH_RANGE.max,
    )
    writeFileSync(statePath(), JSON.stringify({ hubListWidth: "広い" }))
    const read = readRememberedGearPreferences(statePath())
    expect(read.values.hubListWidth).toBe(320)
    expect(read.stored.hubListWidth).toBe(false)
  })
})

describe("writeRememberedGearPreference", () => {
  it("1欄を書いても、ほかの5欄と覚えたキャラクター・新しいセッションの既定・話しかける間合いは残る", () => {
    writeRememberedCharacter("kagami", statePath())
    writeRememberedSessionDefault({ ...BUILTIN_SESSION_DEFAULT, model: "sonnet" }, statePath())
    writeRememberedSpeakingPace({ waitingLine: "off", progressNudge: "10m" }, statePath())
    writeRememberedGearPreference({ field: "revealSpeed", value: "fast" }, statePath())
    writeRememberedGearPreference({ field: "motionPreference", value: "reduce" }, statePath())
    writeRememberedGearPreference({ field: "launchSkill", value: "next-task" }, statePath())
    writeRememberedGearPreference({ field: "hubListWidth", value: 400 }, statePath())
    writeRememberedGearPreference(
      { field: "appearanceAdjust", value: { blur: 4, fill: 70 } },
      statePath(),
    )

    writeRememberedGearPreference(
      { field: "appearanceColor", value: { ground: hexColorSchema.parse("#223344") } },
      statePath(),
    )

    expect(readRememberedGearPreferences(statePath()).values).toEqual({
      appearanceColor: { ground: "#223344" },
      appearanceAdjust: { blur: 4, fill: 70 },
      revealSpeed: "fast",
      motionPreference: "reduce",
      launchSkill: "next-task",
      hubListWidth: 400,
    })
    expect(readRememberedCharacter(statePath())).toBe("kagami")
    expect(readRememberedSessionDefault(statePath()).model).toBe("sonnet")
    expect(readRememberedSpeakingPace(statePath())).toEqual({
      waitingLine: "off",
      progressNudge: "10m",
    })
  })

  it("書いていない欄は state.json に現れず、stored は偽のまま", () => {
    writeRememberedGearPreference({ field: "launchSkill", value: "next-task" }, statePath())
    expect(readRememberedGearPreferences(statePath()).stored).toEqual({
      appearanceColor: false,
      appearanceAdjust: false,
      revealSpeed: false,
      motionPreference: false,
      launchSkill: true,
      hubListWidth: false,
    })
  })
})

describe("書き込み関数", () => {
  const SEED = {
    character: "tsukumo",
    futureField: { 架空: "新しい版だけが知る欄" },
    sessionDefault: { model: "no-such-model", effort: "high", permissionMode: "plan" },
    backgroundModels: { recommendation: "opus", welcomeGreeting: "gpt-9" },
    speakingPace: { waitingLine: "9m", progressNudge: "off" },
    appearanceAdjust: { blur: 99, fill: "濃い" },
  }

  const WRITTEN = {
    character: "kagami",
    sessionDefault: {
      model: "sonnet",
      effort: "high",
      permissionMode: "plan",
      figurePreference: "text",
    },
    backgroundModels: { ...BUILTIN_BACKGROUND_MODELS, chatConsolidation: "sonnet" },
    speakingPace: { waitingLine: "off", progressNudge: "10m" },
    revealSpeed: "fast",
  } as const

  it.each<[string, keyof typeof WRITTEN, (path: string) => boolean]>([
    [
      "writeRememberedCharacter",
      "character",
      (path) => writeRememberedCharacter(WRITTEN.character, path),
    ],
    [
      "writeRememberedSessionDefault",
      "sessionDefault",
      (path) => writeRememberedSessionDefault(WRITTEN.sessionDefault, path),
    ],
    [
      "writeRememberedBackgroundModels",
      "backgroundModels",
      (path) => writeRememberedBackgroundModels(WRITTEN.backgroundModels, path),
    ],
    [
      "writeRememberedSpeakingPace",
      "speakingPace",
      (path) => writeRememberedSpeakingPace(WRITTEN.speakingPace, path),
    ],
    [
      "writeRememberedGearPreference",
      "revealSpeed",
      (path) =>
        writeRememberedGearPreference({ field: "revealSpeed", value: WRITTEN.revealSpeed }, path),
    ],
  ])(
    "%s は %s の欄だけを置換し、未知のキーと検証に落ちた値をファイルに生のまま保持する",
    (_writer, field, write) => {
      writeFileSync(statePath(), JSON.stringify(SEED))

      expect(write(statePath())).toBe(true)

      expect(JSON.parse(readFileSync(statePath(), "utf8"))).toEqual({
        ...SEED,
        [field]: WRITTEN[field],
      })
    },
  )

  it.each([
    { label: "読み取りの権限が無い", content: JSON.stringify(SEED), mode: 0o000 },
    { label: "末尾にカンマが残った JSON", content: '{"character":"tsukumo",}', mode: 0o644 },
    { label: "配列", content: "[1, 2]", mode: 0o644 },
    { label: "null", content: "null", mode: 0o644 },
  ])(
    "$label state.json は、1欄を書いても中身と権限が変わらず false を返す",
    ({ content, mode }) => {
      writeFileSync(statePath(), content)
      chmodSync(statePath(), mode)

      const written = writeRememberedGearPreference(
        { field: "revealSpeed", value: WRITTEN.revealSpeed },
        statePath(),
      )

      try {
        expect(statSync(statePath()).mode & 0o777).toBe(mode)
      } finally {
        chmodSync(statePath(), 0o644)
      }
      expect(readFileSync(statePath(), "utf8")).toBe(content)
      expect(written).toBe(false)
    },
  )

  it("state.json が無く置き場に書けないときは false を返す", () => {
    chmodSync(dir(), 0o500)
    try {
      expect(writeRememberedCharacter(WRITTEN.character, statePath())).toBe(false)
    } finally {
      chmodSync(dir(), 0o700)
    }
  })
})

describe("組の書き込み関数", () => {
  it.each([
    {
      group: "sessionDefault",
      first: (path: string) => writeRememberedSessionDefault({ model: "sonnet" }, path),
      second: (path: string) =>
        writeRememberedSessionDefault({ permissionMode: "acceptEdits" }, path),
      read: readRememberedSessionDefault,
      expected: { ...BUILTIN_SESSION_DEFAULT, model: "sonnet", permissionMode: "acceptEdits" },
    },
    {
      group: "backgroundModels",
      first: (path: string) => writeRememberedBackgroundModels({ welcomeGreeting: "opus" }, path),
      second: (path: string) => writeRememberedBackgroundModels({ recommendation: "sonnet" }, path),
      read: readRememberedBackgroundModels,
      expected: { ...BUILTIN_BACKGROUND_MODELS, welcomeGreeting: "opus", recommendation: "sonnet" },
    },
    {
      group: "speakingPace",
      first: (path: string) => writeRememberedSpeakingPace({ waitingLine: "off" }, path),
      second: (path: string) => writeRememberedSpeakingPace({ progressNudge: "10m" }, path),
      read: readRememberedSpeakingPace,
      expected: { waitingLine: "off", progressNudge: "10m" },
    },
  ])(
    "$group は、別の書き手が先に書いた欄を後の1欄の書き込みで消さない",
    ({ first, second, read, expected }) => {
      expect(first(statePath())).toBe(true)
      expect(second(statePath())).toBe(true)

      expect(read(statePath())).toEqual(expected)
    },
  )

  it.each([
    {
      group: "sessionDefault",
      seed: { model: "claude-next", permissionMode: "superMode", futureField: "新しい版の欄" },
      write: (path: string) => writeRememberedSessionDefault({ effort: "high" }, path),
      change: { effort: "high" },
    },
    {
      group: "backgroundModels",
      seed: { recommendation: "claude-next", futureRole: "haiku" },
      write: (path: string) => writeRememberedBackgroundModels({ welcomeGreeting: "sonnet" }, path),
      change: { welcomeGreeting: "sonnet" },
    },
    {
      group: "speakingPace",
      seed: { waitingLine: "9m", futurePace: "1m" },
      write: (path: string) => writeRememberedSpeakingPace({ progressNudge: "off" }, path),
      change: { progressNudge: "off" },
    },
  ])(
    "$group の1欄を書いても、組の中の知らない欄と知らない値は生のまま残る",
    ({ group, seed, write, change }) => {
      writeFileSync(statePath(), JSON.stringify({ futureTop: 1, [group]: seed }))

      expect(write(statePath())).toBe(true)

      expect(JSON.parse(readFileSync(statePath(), "utf8"))).toEqual({
        futureTop: 1,
        [group]: { ...seed, ...change },
      })
    },
  )

  it("組の欄が record でなければ、変えた欄だけの組で書き直す", () => {
    writeFileSync(statePath(), JSON.stringify({ character: "kagami", sessionDefault: "壊れた" }))

    expect(writeRememberedSessionDefault({ model: "haiku" }, statePath())).toBe(true)

    expect(JSON.parse(readFileSync(statePath(), "utf8"))).toEqual({
      character: "kagami",
      sessionDefault: { model: "haiku" },
    })
  })
})
