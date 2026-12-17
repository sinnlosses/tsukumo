import { describe, expect, it } from "vitest"

import {
  parseWelcomeGreeting,
  welcomeGreetingQuery,
  type WelcomeGreetingMaterial,
} from "../../../../src/server/welcome-greeting/core/welcome-greeting.ts"
import { WELCOME_LINE_REQUESTED_CHARS } from "../../../../src/server/welcome-greeting/core/welcome-line.ts"
import type { WelcomeRejection } from "../../../../src/shared/diagnostic/welcome-writing.ts"

// すべて手で書いた架空の材料と出力。

/** 1行を検査する上限（文字）。 */
const LINE_LIMIT_CHARS = 60

const MATERIAL: WelcomeGreetingMaterial = {
  persona: "# 架空の人格\n\n架空の口調で話す。",
  expressions: [
    { name: "default", role: "通常", label: "架空のふつう" },
    { name: "excited", role: "高揚", label: "架空のわくわく" },
  ],
  calendar: { month: 10, dayOfWeek: 6, hour: 8 },
  visit: { kind: "start" },
  recent: [{ withCard: "架空の前の挨拶、{札} だ", withoutCard: "架空の前の挨拶" }],
}

const OUTPUT = {
  withCard: "架空の挨拶、{札} からいこう",
  withoutCard: "架空の挨拶だけ",
  expression: "excited",
}

const RESUMED = { ...MATERIAL, visit: { kind: "resume", away: "数時間" } } as const

const RESUMED_OUTPUT = { ...OUTPUT, withRemaining: "架空のおかえり、{残り} が残ってる" }

describe("welcomeGreetingQuery", () => {
  it("渡したモデルを問い合わせに載せる", () => {
    expect(welcomeGreetingQuery(MATERIAL, "haiku").model).toBe("haiku")
  })

  it("人格を指示文の前に置き、材料・表情の選択肢・直近の挨拶を依頼の文面に書く", () => {
    const query = welcomeGreetingQuery(MATERIAL, "sonnet")

    expect(query.systemPrompt.startsWith("# 架空の人格")).toBe(true)
    expect(query.prompt).toBe(
      [
        "## 材料",
        "- 月: 10月",
        "- 曜日: 土曜",
        "- 時間帯: 朝",
        "- 迎え方: 新しく始める",
        "",
        "## 表情の選択肢",
        "- default: 通常（架空のふつう）。特に感情を乗せない、ふだんの話し方のとき",
        "- excited: 高揚（架空のわくわく）。わくわくする・うれしい・勢いづいているとき",
        "",
        "## 直近の挨拶（同じ言い回しを避ける）",
        "- 架空の前の挨拶、{札} だ",
        "- 架空の前の挨拶",
      ].join("\n"),
    )
  })

  it("続きから起こしたときは、続きからの印と前回からの経過の帯だけを足し、会話の文面は書かない", () => {
    const query = welcomeGreetingQuery(RESUMED, "sonnet")

    expect(query.prompt).toBe(
      [
        "## 材料",
        "- 月: 10月",
        "- 曜日: 土曜",
        "- 時間帯: 朝",
        "- 迎え方: 前回の続きに戻ってきた",
        "- 前回から: 数時間",
        "",
        "## 表情の選択肢",
        "- default: 通常（架空のふつう）。特に感情を乗せない、ふだんの話し方のとき",
        "- excited: 高揚（架空のわくわく）。わくわくする・うれしい・勢いづいているとき",
        "",
        "## 直近の挨拶（同じ言い回しを避ける）",
        "- 架空の前の挨拶、{札} だ",
        "- 架空の前の挨拶",
      ].join("\n"),
    )
    expect(query.systemPrompt).toContain("## 続きから迎えるとき")
    expect(query.systemPrompt).toContain("{残り}")
  })

  it("人格が空なら指示文だけ", () => {
    const query = welcomeGreetingQuery({ ...MATERIAL, persona: "" }, "sonnet")

    expect(query.systemPrompt.startsWith("あなたはいま")).toBe(true)
  })

  it("指示文は検査の上限より短い字数を頼む", () => {
    const { systemPrompt } = welcomeGreetingQuery(MATERIAL, "sonnet")

    expect(systemPrompt).toContain(`${String(WELCOME_LINE_REQUESTED_CHARS)}字まで`)
    expect(systemPrompt).not.toContain(`${String(LINE_LIMIT_CHARS)}字まで`)
  })

  it("出力の形は挨拶の2文と表情だけで、表情を選択肢の名前に限る", () => {
    expect(welcomeGreetingQuery(MATERIAL, "sonnet").schema).toMatchObject({
      properties: { expression: { enum: ["default", "excited"] } },
      required: ["withCard", "withoutCard", "expression"],
      additionalProperties: false,
    })
  })

  it("続きから迎えるときだけ、残りを差し込む文も欠かさず書かせる", () => {
    expect(welcomeGreetingQuery(RESUMED, "sonnet").schema).toMatchObject({
      required: ["withCard", "withoutCard", "withRemaining", "expression"],
      additionalProperties: false,
    })
  })
})

describe("parseWelcomeGreeting", () => {
  it("検査を通れば、前後の空白を落とした挨拶にする", () => {
    expect(
      parseWelcomeGreeting({ ...OUTPUT, withoutCard: " 架空の挨拶だけ \n" }, MATERIAL),
    ).toEqual({ kind: "accepted", value: OUTPUT })
  })

  it.each<[string, Record<string, unknown>, WelcomeRejection]>([
    ["札ありの文に差し込み口が無い", { withCard: "架空の挨拶" }, "mark-count"],
    ["札ありの文に差し込み口が2つある", { withCard: "{札} と {札}" }, "mark-count"],
    ["札なしの文に差し込み口がある", { withoutCard: "{札} だけ" }, "mark-count"],
    ["空", { withoutCard: "  " }, "empty"],
    ["改行入り", { withoutCard: "架空の\n挨拶" }, "newline"],
    ["JSON の配列に包まれている", { withCard: '["架空の挨拶、{札} だ"]' }, "json-encoded"],
    ["JSON の文字列に包まれている", { withoutCard: '"架空の挨拶"' }, "json-encoded"],
    [
      "道具の引数の開きの印が漏れている",
      { withCard: '<parameter name="withCard">架空の挨拶、{札} だ' },
      "markup-leaked",
    ],
    [
      "道具の引数の閉じの印が漏れている",
      { withoutCard: "架空の挨拶</parameter>" },
      "markup-leaked",
    ],
    ["上限を超える", { withoutCard: "あ".repeat(LINE_LIMIT_CHARS + 1) }, "too-long"],
    ["知らない表情", { expression: "架空の表情" }, "unknown-expression"],
    ["表情が無い", { expression: undefined }, "missing"],
    ["直近と同じ札ありの文", { withCard: "架空の前の挨拶、{札} だ" }, "repeated"],
    ["直近と同じ札なしの文", { withoutCard: "架空の前の挨拶" }, "repeated"],
    ["文字列でない", { withCard: 1 }, "missing"],
  ])("%s なら落とす", (_, patch, reason) => {
    expect(parseWelcomeGreeting({ ...OUTPUT, ...patch }, MATERIAL)).toEqual({
      kind: "rejected",
      reason,
    })
  })

  it("頼んだ字数を超えても、検査の上限ちょうどまでの文は通す", () => {
    const longest = "あ".repeat(LINE_LIMIT_CHARS)
    expect(WELCOME_LINE_REQUESTED_CHARS).toBeLessThan(LINE_LIMIT_CHARS)

    expect(parseWelcomeGreeting({ ...OUTPUT, withoutCard: longest }, MATERIAL)).toMatchObject({
      kind: "accepted",
      value: { withoutCard: longest },
    })
  })

  it("字数はコードポイントで数える（サロゲートペア1文字を1字とする）", () => {
    const longest = "😀".repeat(LINE_LIMIT_CHARS)

    expect(parseWelcomeGreeting({ ...OUTPUT, withoutCard: longest }, MATERIAL)).toMatchObject({
      kind: "accepted",
    })
    expect(parseWelcomeGreeting({ ...OUTPUT, withoutCard: `${longest}😀` }, MATERIAL)).toEqual({
      kind: "rejected",
      reason: "too-long",
    })
  })

  it("オブジェクトでなければ落とす", () => {
    expect(parseWelcomeGreeting("架空", MATERIAL)).toEqual({ kind: "rejected", reason: "missing" })
  })

  it("新しく始めるときは、残りを差し込む文が届いても挨拶に持たせない", () => {
    expect(parseWelcomeGreeting(RESUMED_OUTPUT, MATERIAL)).toEqual({
      kind: "accepted",
      value: OUTPUT,
    })
  })

  it("続きから迎えるときは、残りを差し込む文を持つ挨拶にする", () => {
    expect(parseWelcomeGreeting(RESUMED_OUTPUT, RESUMED)).toEqual({
      kind: "accepted",
      value: RESUMED_OUTPUT,
    })
  })

  it.each<[string, Record<string, unknown>, WelcomeRejection]>([
    ["残りを差し込む文が無い", { withRemaining: undefined }, "missing"],
    ["残りを差し込む文に差し込み口が無い", { withRemaining: "架空のおかえり" }, "mark-count"],
    ["残りを差し込む文に差し込み口が2つある", { withRemaining: "{残り} と {残り}" }, "mark-count"],
    ["残りを差し込む文に札の差し込み口がある", { withRemaining: "{札} の {残り}" }, "mark-count"],
    ["札ありの文に残りの差し込み口がある", { withCard: "{札} の {残り}" }, "mark-count"],
    ["札なしの文に残りの差し込み口がある", { withoutCard: "{残り} だけ" }, "mark-count"],
  ])("続きから迎えるとき、%s なら落とす", (_, patch, reason) => {
    expect(parseWelcomeGreeting({ ...RESUMED_OUTPUT, ...patch }, RESUMED)).toEqual({
      kind: "rejected",
      reason,
    })
  })
})

describe("welcomeGreetingQuery（時刻の帯）", () => {
  it.each<[number, string]>([
    [0, "深夜"],
    [4, "深夜"],
    [5, "朝"],
    [9, "朝"],
    [10, "昼"],
    [15, "昼"],
    [16, "夕方"],
    [18, "夕方"],
    [19, "夜"],
    [23, "夜"],
  ])("%d 時は %s", (hour, band) => {
    const query = welcomeGreetingQuery(
      { ...MATERIAL, calendar: { ...MATERIAL.calendar, hour } },
      "sonnet",
    )

    expect(query.prompt.split("\n")[3]).toBe(`- 時間帯: ${band}`)
  })
})
