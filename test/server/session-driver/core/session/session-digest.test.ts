import { describe, expect, it } from "vitest"

import { EMPTY_INPUT_LEDGER } from "../../../../../src/server/session-driver/core/session/input-ledger.ts"
import { toSessionReading } from "../../../../../src/server/session-driver/core/session/session-digest.ts"
import { toRestoredEvents } from "../../../../../src/server/session-driver/core/session/session-restore.ts"
import type { Expression } from "../../../../../src/shared/character-pack/expression.ts"
import { MAX_SESSION_SUMMARY_LENGTH } from "../../../../../src/shared/session/session-digest.ts"
import {
  MAX_SESSION_TURN_COUNT,
  MAX_SESSION_TURN_TEXT_LENGTH,
} from "../../../../../src/shared/session/session-turn-list.ts"
import {
  assistantMessage,
  REPORT_TOOL_FULL_NAME,
  SPEAK_TOOL_FULL_NAME,
  userMessage,
} from "../../../../fixture/sdk-message.ts"

const EXPRESSIONS: readonly Expression[] = ["default", "proud"]

function reportCall(id: string, input: Readonly<Record<string, unknown>>): unknown {
  return assistantMessage([{ type: "tool_use", id, name: REPORT_TOOL_FULL_NAME, input }])
}

function toolResult(id: string, isError: boolean): unknown {
  return userMessage([
    {
      type: "tool_result",
      tool_use_id: id,
      content: isError ? "架空の差し戻し" : "ok",
      is_error: isError,
    },
  ])
}

function toSessionDigest(messages: unknown, expressions: readonly Expression[]) {
  return toSessionReading(messages, expressions).digest
}

describe("やり取りの並び", () => {
  const turnListOf = (messages: unknown) => toSessionReading(messages, EXPRESSIONS).turnList

  it("依頼の1行目と、そのやり取りで最後に通った report の結論の1文目を古い順に並べる", () => {
    const messages = [
      userMessage("\n架空の依頼その1\n架空の2行目"),
      reportCall("r-1", { conclusion: ["架空の途中の結論。"] }),
      toolResult("r-1", false),
      reportCall("r-2", { conclusion: ["架空の結論。", "架空の2文目。"] }),
      toolResult("r-2", false),
      userMessage("架空の依頼その2"),
    ]

    expect(turnListOf(messages)).toEqual({
      kind: "known",
      turns: [
        { request: "架空の依頼その1", conclusion: "架空の結論。", reportToolUseId: "r-2" },
        { request: "架空の依頼その2" },
      ],
      omittedCount: 0,
    })
  })

  it("通った report の題と呼び出しの ID を、結論が空でもやり取りに載せる", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: [], turnTitle: "架空の題" }),
      toolResult("r-1", false),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [{ turnTitle: "架空の題", reportToolUseId: "r-1" }],
    })
  })

  it("題の欄が無い古い記録は、題を無しにして呼び出しの ID だけを載せる", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: ["架空の結論。"] }),
      toolResult("r-1", false),
    ]

    expect(turnListOf(messages)).toEqual({
      kind: "known",
      turns: [{ request: "架空の依頼その1", conclusion: "架空の結論。", reportToolUseId: "r-1" }],
      omittedCount: 0,
    })
  })

  it("差し戻しのあとの出し直しは、省いた題を引き継いで出し直しの ID を載せる", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: ["架空の結論。"], turnTitle: "架空の題" }),
      toolResult("r-1", true),
      reportCall("r-2", {}),
      toolResult("r-2", false),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [{ turnTitle: "架空の題", reportToolUseId: "r-2" }],
    })
  })

  it("同じやり取りで2回通ったら、後の report の題と ID を載せる", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: ["架空の途中の結論。"], turnTitle: "架空の途中の題" }),
      toolResult("r-1", false),
      reportCall("r-2", { conclusion: ["架空の結論。"], turnTitle: "架空の題" }),
      toolResult("r-2", false),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [{ turnTitle: "架空の題", reportToolUseId: "r-2" }],
    })
  })

  it("差し戻された report の結論は拾わない", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: ["架空の通った結論。"] }),
      toolResult("r-1", false),
      reportCall("r-2", { conclusion: ["架空の差し戻した結論。"] }),
      toolResult("r-2", true),
      userMessage("架空の依頼その2"),
      reportCall("r-3", { conclusion: ["架空の差し戻した結論。"] }),
      toolResult("r-3", true),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [
        { request: "架空の依頼その1", conclusion: "架空の通った結論。" },
        { request: "架空の依頼その2" },
      ],
    })
    expect(JSON.stringify(turnListOf(messages))).not.toContain("架空の差し戻した結論")
  })

  it("結果の届かないまま次の依頼が来た report の結論は、呼んだやり取りに付ける", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", { conclusion: ["架空の結論。"] }),
      userMessage("架空の依頼その2"),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [{ conclusion: "架空の結論。" }, { request: "架空の依頼その2" }],
    })
  })

  it("依頼も結論も、切った印の … を含めて上限の字数に収める", () => {
    const long = "架".repeat(MAX_SESSION_TURN_TEXT_LENGTH + 1)
    const fits = "空".repeat(MAX_SESSION_TURN_TEXT_LENGTH)
    const messages = [
      userMessage(long),
      reportCall("r-1", { conclusion: [fits] }),
      toolResult("r-1", false),
    ]

    expect(turnListOf(messages)).toMatchObject({
      turns: [{ request: `${"架".repeat(MAX_SESSION_TURN_TEXT_LENGTH - 1)}…`, conclusion: fits }],
    })
  })

  it("新しいほうの上限の件数だけを残し、それより前は件数にする", () => {
    const messages = Array.from({ length: MAX_SESSION_TURN_COUNT + 3 }, (_, index) =>
      userMessage(`架空の依頼${String(index)}`),
    )
    const turnList = turnListOf(messages)

    expect(turnList).toMatchObject({ omittedCount: 3 })
    expect(turnList.kind === "known" && turnList.turns.map((turn) => turn.request)).toEqual(
      Array.from(
        { length: MAX_SESSION_TURN_COUNT },
        (_, index) => `架空の依頼${String(index + 3)}`,
      ),
    )
  })

  it("列でなければ読めなかったものとして扱う", () => {
    expect(turnListOf(undefined)).toEqual({ kind: "unavailable" })
  })
})

describe("toSessionDigest", () => {
  it("依頼の数・最後に通った report の要約・最後のセリフを拾う", () => {
    const messages = [
      userMessage("架空の依頼その1"),
      reportCall("r-1", {
        conclusion: ["架空の一"],
        sessionSummary: "架空の古い要約",
        closing: { text: "架空の締めその1", expression: "default" },
      }),
      toolResult("r-1", false),
      userMessage("架空の依頼その2"),
      assistantMessage([
        {
          type: "tool_use",
          id: "t-1",
          name: SPEAK_TOOL_FULL_NAME,
          input: { text: "架空の途中のセリフ", expression: "default" },
        },
      ]),
      toolResult("t-1", false),
      reportCall("r-2", {
        conclusion: ["架空の二"],
        sessionSummary: "架空の新しい要約。",
        sessionRemaining: "架空の残り。",
        closing: { text: "架空の締めその2", expression: "proud" },
      }),
      toolResult("r-2", false),
    ]

    expect(toSessionDigest(messages, EXPRESSIONS)).toEqual({
      kind: "known",
      requestCount: 2,
      summary: "架空の新しい要約。",
      remaining: "架空の残り。",
      lastLine: "架空の締めその2",
    })
  })

  describe("残り", () => {
    const digestOf = (input: Readonly<Record<string, unknown>>) =>
      toSessionDigest(
        [userMessage("架空の依頼"), reportCall("r-1", input), toolResult("r-1", false)],
        EXPRESSIONS,
      )

    it("sessionRemaining の欄があれば、要約は読まずにそのまま残す", () => {
      expect(
        digestOf({
          conclusion: ["架空の結論"],
          sessionSummary: "架空の要約。\n\n残り：架空の要約の中の残り。",
          sessionRemaining: "架空の欄の残り。",
        }),
      ).toMatchObject({
        summary: "架空の要約。\n\n残り：架空の要約の中の残り。",
        remaining: "架空の欄の残り。",
      })
    })

    it("sessionRemaining が空白だけなら残りは無く、要約の「残り：」の段落も読まない", () => {
      expect(
        digestOf({
          conclusion: ["架空の結論"],
          sessionSummary: "架空の要約。\n\n残り：架空の要約の中の残り。",
          sessionRemaining: "  ",
        }),
      ).toMatchObject({
        summary: "架空の要約。\n\n残り：架空の要約の中の残り。",
        remaining: undefined,
      })
    })

    it("sessionRemaining の欄が無ければ、要約の「残り：」の段落は要約に残り、残りは無い", () => {
      const summary = "架空の要約。\n\n残り：架空の要約の中の残り。"
      expect(digestOf({ conclusion: ["架空の結論"], sessionSummary: summary })).toMatchObject({
        summary,
        remaining: undefined,
      })
    })
  })

  it("差し戻された report の要約は拾わず、要約の無い report はその前の要約を残す", () => {
    const messages = [
      userMessage("架空の依頼"),
      reportCall("r-1", { conclusion: ["架空の一"], sessionSummary: "架空の通った要約" }),
      toolResult("r-1", false),
      userMessage("架空の依頼その2"),
      reportCall("r-2", { conclusion: ["架空の二"], sessionSummary: "架空の差し戻された要約" }),
      toolResult("r-2", true),
      userMessage("架空の依頼その3"),
      reportCall("r-3", { conclusion: ["架空の三"] }),
      toolResult("r-3", false),
    ]

    expect(toSessionDigest(messages, EXPRESSIONS)).toMatchObject({
      kind: "known",
      summary: "架空の通った要約",
    })
  })

  it("差し戻しのあと同じターンで欄を省いた出し直しは、差し戻した呼び出しの要約・残り・締めを引き継ぐ", () => {
    const messages = [
      userMessage("架空の依頼"),
      reportCall("r-1", {
        conclusion: ["架空の一"],
        sessionSummary: "架空の差し戻した要約",
        sessionRemaining: "架空の差し戻した残り",
        closing: { text: "架空の差し戻した締め", expression: "default" },
      }),
      toolResult("r-1", true),
      reportCall("r-2", { conclusion: ["架空の直した結論"] }),
      toolResult("r-2", false),
    ]

    expect(toSessionDigest(messages, EXPRESSIONS)).toMatchObject({
      summary: "架空の差し戻した要約",
      remaining: "架空の差し戻した残り",
      lastLine: "架空の差し戻した締め",
    })
  })

  it("差し戻された speak のセリフは最後のセリフに拾わない", () => {
    const messages = [
      userMessage("架空の依頼"),
      speakCall("s-1", "架空の通ったセリフ"),
      toolResult("s-1", false),
      speakCall("s-2", "架空の差し戻されたセリフ"),
      toolResult("s-2", true),
    ]

    expect(toSessionDigest(messages, EXPRESSIONS)).toMatchObject({
      lastLine: "架空の通ったセリフ",
    })
  })

  it("要約は上限で切って … を足し、要約もセリフも無ければ undefined", () => {
    const long = "架".repeat(MAX_SESSION_SUMMARY_LENGTH + 10)
    const withLong = [
      userMessage("架空の依頼"),
      reportCall("r-1", { conclusion: ["架空の一"], sessionSummary: long }),
      toolResult("r-1", false),
    ]

    expect(toSessionDigest(withLong, EXPRESSIONS)).toMatchObject({
      summary: `${"架".repeat(MAX_SESSION_SUMMARY_LENGTH)}…`,
    })
    expect(toSessionDigest([userMessage("架空の依頼")], EXPRESSIONS)).toEqual({
      kind: "known",
      requestCount: 1,
      summary: undefined,
      remaining: undefined,
      lastLine: undefined,
    })
  })

  describe("sessionSummary を一度も書かなかったとき", () => {
    const reports = (count: number): unknown[] =>
      Array.from({ length: count }, (_, index) => [
        userMessage(`架空の依頼${String(index)}`),
        reportCall(`r-${String(index)}`, {
          conclusion: [`架空の結論${String(index)}。`, "補足。"],
        }),
        toolResult(`r-${String(index)}`, false),
      ]).flat()

    it("直近5件の結論の1文目を古い順に箇条で並べて要約の代わりにする", () => {
      expect(toSessionDigest(reports(7), EXPRESSIONS)).toMatchObject({
        summary: [2, 3, 4, 5, 6].map((n) => `- 架空の結論${String(n)}。`).join("\n"),
      })
    })

    it("差し戻された report の結論は並べず、書いた要約があればそれを使う", () => {
      const rejected = [
        userMessage("架空の依頼"),
        reportCall("r-x", { conclusion: ["架空の差し戻した結論。"] }),
        toolResult("r-x", true),
      ]
      expect(toSessionDigest([...reports(1), ...rejected], EXPRESSIONS)).toMatchObject({
        summary: "- 架空の結論0。",
      })
      const written = [
        userMessage("架空の依頼"),
        reportCall("r-w", { conclusion: ["架空の結論。"], sessionSummary: "架空の要約" }),
        toolResult("r-w", false),
      ]
      expect(toSessionDigest([...reports(2), ...written], EXPRESSIONS)).toMatchObject({
        summary: "架空の要約",
      })
    })

    it("finished で sessionRemaining を省いた report は、前の残りを消し、要約の「残り」段落も残りに移さない", () => {
      const messages = [
        userMessage("架空の依頼"),
        reportCall("r-1", { conclusion: ["架空の一"], sessionRemaining: "架空の前の残り" }),
        toolResult("r-1", false),
        userMessage("架空の依頼その2"),
        reportCall("r-2", {
          conclusion: ["架空の二"],
          task: { id: "T-1", name: "架空の作業", outcome: "finished" },
          sessionSummary: "架空の要約。\n\n残りの作業は架空の話。",
        }),
        toolResult("r-2", false),
      ]
      expect(toSessionDigest(messages, EXPRESSIONS)).toMatchObject({
        summary: "架空の要約。\n\n残りの作業は架空の話。",
        remaining: undefined,
      })
    })

    it("sessionRemaining を省いた report の残りは無い", () => {
      expect(toSessionDigest(reports(1), EXPRESSIONS)).toMatchObject({ remaining: undefined })
    })
  })

  it("列でなければ読めなかったものとして扱う", () => {
    expect(toSessionDigest(undefined, EXPRESSIONS)).toEqual({ kind: "unavailable" })
  })
})

// 復元（`toRestoredEvents`）の結果を数える従来の組み方。1パスの畳み方と食い違わないことを守る。
function digestViaRestoredEvents(messages: readonly unknown[]): unknown {
  const events = toRestoredEvents(messages, EXPRESSIONS, EMPTY_INPUT_LEDGER).map(
    ({ event }) => event,
  )
  const summary = events
    .flatMap((event) =>
      event.kind === "report" && event.sessionSummary !== undefined ? [event.sessionSummary] : [],
    )
    .at(-1)
  const remaining = events
    .flatMap((event) => (event.kind === "report" ? [event.sessionRemaining] : []))
    .at(-1)
  return {
    kind: "known",
    requestCount: events.filter((event) => event.kind === "request").length,
    remaining: remaining?.kind === "remaining" ? remaining.text : undefined,
    summary:
      summary === undefined
        ? undefined
        : summary.trim().slice(0, MAX_SESSION_SUMMARY_LENGTH) +
          (summary.trim().length > MAX_SESSION_SUMMARY_LENGTH ? "…" : ""),
    lastLine: events.flatMap((event) => (event.kind === "speech" ? [event.text] : [])).at(-1),
  }
}

function speakCall(id: string, text: string): unknown {
  return assistantMessage([
    {
      type: "tool_use",
      id,
      name: SPEAK_TOOL_FULL_NAME,
      input: { text, expression: "default" },
    },
  ])
}

const withClosing = (n: string): Readonly<Record<string, unknown>> => ({
  conclusion: [`架空の結論${n}`],
  sessionSummary: `架空の要約${n}`,
  closing: { text: `架空の締め${n}`, expression: "proud" },
})

describe("toSessionDigest と toRestoredEvents の一致", () => {
  const cases: Readonly<Record<string, readonly unknown[]>> = {
    "通った report と差し戻された report が混ざる": [
      userMessage("架空の依頼1"),
      reportCall("r-1", withClosing("1")),
      toolResult("r-1", false),
      userMessage("架空の依頼2"),
      reportCall("r-2", withClosing("2")),
      toolResult("r-2", true),
    ],
    "結果の無い report で終わる": [userMessage("架空の依頼"), reportCall("r-1", withClosing("1"))],
    "結果待ちの report のまま次の依頼が来る": [
      userMessage("架空の依頼1"),
      reportCall("r-1", withClosing("1")),
      userMessage("架空の依頼2"),
      speakCall("s-1", "架空のセリフ"),
    ],
    "要約の無い report と要約の古い report": [
      userMessage("架空の依頼"),
      reportCall("r-1", withClosing("1")),
      toolResult("r-1", false),
      reportCall("r-2", { conclusion: ["架空の結論2"] }),
      toolResult("r-2", false),
    ],
    "残りを書いた report と、そのあと差し戻された report": [
      userMessage("架空の依頼"),
      reportCall("r-1", { ...withClosing("1"), sessionRemaining: "架空の残り1" }),
      toolResult("r-1", false),
      reportCall("r-2", { ...withClosing("2"), sessionRemaining: "架空の残り2" }),
      toolResult("r-2", true),
    ],
    "差し戻しのあと欄を省いて出し直した report": [
      userMessage("架空の依頼"),
      reportCall("r-1", { ...withClosing("1"), sessionRemaining: "架空の残り1" }),
      toolResult("r-1", true),
      reportCall("r-2", { conclusion: ["架空の結論2"] }),
      toolResult("r-2", false),
    ],
    "speak だけ": [userMessage("架空の依頼"), speakCall("s-1", "架空のセリフ")],
    "通った speak と差し戻された speak が混ざる": [
      userMessage("架空の依頼"),
      speakCall("s-1", "架空の通ったセリフ"),
      toolResult("s-1", false),
      speakCall("s-2", "架空の差し戻されたセリフ"),
      toolResult("s-2", true),
    ],
    "依頼より前に report が来る": [
      reportCall("r-1", withClosing("1")),
      toolResult("r-1", false),
      userMessage("架空の依頼"),
    ],
    空: [],
    壊れた要素を含む: [
      null,
      { type: "unknown-type" },
      userMessage("架空の依頼"),
      "壊れた要素",
      speakCall("s-1", "架空のセリフ"),
    ],
    "同じ toolUseId が2つある": [
      userMessage("架空の依頼"),
      reportCall("r-1", withClosing("1")),
      reportCall("r-1", withClosing("2")),
      toolResult("r-1", false),
      toolResult("r-1", true),
    ],
  }

  it.each(Object.entries(cases))("%s", (_name, messages) => {
    expect(toSessionDigest(messages, EXPRESSIONS)).toEqual(digestViaRestoredEvents(messages))
  })
})
