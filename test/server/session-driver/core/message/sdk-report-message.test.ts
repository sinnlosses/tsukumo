import { describe, expect, it } from "vitest"

import { toSessionEvents } from "../../../../../src/server/session-driver/core/message/sdk-message.ts"
import { reportArgumentCharsOf } from "../../../../../src/shared/report/report-argument-size.ts"
import { reportEvent, reportOfDrawn } from "../../../../fixture/report-event.ts"
import {
  assistantMessageWithoutUuid,
  EXPRESSIONS,
} from "../../../../fixture/sdk-assistant-message.ts"
import { REPORT_TOOL_FULL_NAME } from "../../../../fixture/sdk-message.ts"

describe("toSessionEvents（report ツール）", () => {
  it("メインの report の呼び出しはレポートにする（ツールの開始にはしない）", () => {
    const message = assistantMessageWithoutUuid([
      {
        type: "tool_use",
        id: "toolu_r1",
        name: REPORT_TOOL_FULL_NAME,
        input: {
          conclusion: ["架空の結論。"],
          favor: "架空のお願い",
          checks: [{ status: "ok", label: "架空の検査", detail: "架空の件数" }], // figure・command・howToVerify の無い前の形
          closing: { text: "架空の締め", expression: "proud" },
          waitingLine: { text: "架空の待ちの一言", expression: "thinking" },
          sessionSummary: "架空の要約",
        },
      },
    ])

    expect(toSessionEvents(message, EXPRESSIONS)).toEqual([
      reportEvent({
        toolUseId: "toolu_r1",
        argumentChars: expect.objectContaining({ total: expect.any(Number) }),
        conclusion: "架空の結論。",
        favor: "架空のお願い",
        checks: [
          {
            status: "ok",
            label: "架空の検査",
            figure: "",
            command: "",
            detail: "架空の件数",
            howToVerify: "",
          },
        ],
        closing: { kind: "speech", text: "架空の締め", expression: "proud" },
        waitingLine: { kind: "speech", text: "架空の待ちの一言", expression: "thinking" },
        sessionSummary: "架空の要約",
      }),
    ])
  })

  it("sections・body だけの旧い引数は読まず、部品の無いレポートにする", () => {
    const [event] = toSessionEvents(
      assistantMessageWithoutUuid([
        {
          type: "tool_use",
          id: "toolu_r1",
          name: REPORT_TOOL_FULL_NAME,
          input: {
            conclusion: ["架空の結論。"],
            sections: [{ blocks: [{ kind: "text", text: "架空。" }] }],
            body: "架空の本文",
          },
        },
      ]),
      EXPRESSIONS,
    )

    expect(event).toMatchObject({ kind: "report", components: [], droppedCount: 0 })
  })

  it("components に形に合わない部品を混ぜると、落とした数が droppedCount に出て、残りは components に入る", () => {
    const message = assistantMessageWithoutUuid([
      {
        type: "tool_use",
        id: "toolu_r1",
        name: REPORT_TOOL_FULL_NAME,
        input: {
          components: [
            { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
            { id: "s1", component: "Section", heading: "架空の節", children: ["p1"] },
            { id: "p1", component: "Paragraph", text: "架空の段落。" },
            { id: "x1", component: "架空の部品" },
            { id: "x2", component: "Paragraph" },
          ],
        },
      },
    ])

    const [event] = toSessionEvents(message, EXPRESSIONS)

    expect(event).toMatchObject({ kind: "report", droppedCount: 2 })
    expect(event?.kind === "report" && event.components.map((part) => part.id)).toEqual([
      "root",
      "s1",
      "p1",
    ])
  })

  it("report の workPlanClosing はイベントに乗せ、形の崩れは none に畳む", () => {
    const closings = ["finished", "stopped", "架空の閉じ方"].map((workPlanClosing) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: { conclusion: ["架空の結論。"], workPlanClosing },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.workPlanClosing : "report でない"
    })

    expect(closings).toEqual(["finished", "stopped", "none"])
  })

  it("report の waitingLine が空白だけ・形の崩れなら書かなかったものとして畳む", () => {
    const waitingLines = [{ text: "   ", expression: "default" }, "架空の文字列だけ"].map(
      (waitingLine) => {
        const [event] = toSessionEvents(
          assistantMessageWithoutUuid([
            {
              type: "tool_use",
              id: "toolu_r1",
              name: REPORT_TOOL_FULL_NAME,
              input: { conclusion: ["架空の結論。"], waitingLine },
            },
          ]),
          EXPRESSIONS,
        )
        return event?.kind === "report" ? event.waitingLine : undefined
      },
    )

    expect(waitingLines).toEqual([{ kind: "none" }, { kind: "none" }])
  })

  it("report の turnTitle が無い（古い transcript）・空白だけ・文字列でないなら無いものとして畳む", () => {
    const titles = [undefined, "   ", 42].map((turnTitle) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: { conclusion: ["架空の結論。"], turnTitle },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.turnTitle : "report でない"
    })

    expect(titles).toEqual([undefined, undefined, undefined])
  })

  it("report の sessionSummary が文字列でない・空白だけなら無いものとして畳む", () => {
    const summaries = [42, "   "].map((sessionSummary) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: { conclusion: ["架空の結論。"], sessionSummary },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.sessionSummary : "report でない"
    })

    expect(summaries).toEqual([undefined, undefined])
  })

  it("report の sessionRemaining は文字列なら残り、空白だけなら none、無い（古い transcript）・文字列でないなら unrecorded に畳む", () => {
    const remainings = ["架空の残り", "   ", undefined, 42].map((sessionRemaining) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: {
              conclusion: ["架空の結論。"],
              ...(sessionRemaining === undefined ? {} : { sessionRemaining }),
            },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.sessionRemaining : "report でない"
    })

    expect(remainings).toEqual([
      { kind: "remaining", text: "架空の残り" },
      { kind: "none" },
      { kind: "unrecorded" },
      { kind: "unrecorded" },
    ])
  })

  it("report の continueRequest は remaining の request に畳まれ、sessionRemaining が空なら捨てる", () => {
    const remainings = [
      { sessionRemaining: "架空の残り", continueRequest: " 架空の続きを書いて。 " },
      { sessionRemaining: "架空の残り", continueRequest: "   " },
      { sessionRemaining: "", continueRequest: "架空の続きを書いて。" },
    ].map((fields) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r2",
            name: REPORT_TOOL_FULL_NAME,
            input: { conclusion: ["架空の結論。"], ...fields },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.sessionRemaining : "report でない"
    })

    expect(remainings).toEqual([
      { kind: "remaining", text: "架空の残り", request: "架空の続きを書いて。" },
      { kind: "remaining", text: "架空の残り" },
      { kind: "none" },
    ])
  })

  it("finished の report で sessionRemaining を省いたら none、finished 以外は unrecorded に畳む", () => {
    const remainings = ["finished", "stopped"].map((outcome) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: {
              conclusion: ["架空の結論。"],
              task: { id: "T-1", name: "架空の作業", outcome },
            },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.sessionRemaining : "report でない"
    })

    expect(remainings).toEqual([{ kind: "none" }, { kind: "unrecorded" }])
  })

  it("components が無いときは部品を空に、favor が無いときは空の文字列に、checks が無いときは空の配列に、closing と task が無いときは none に畳む", () => {
    const message = assistantMessageWithoutUuid([
      {
        type: "tool_use",
        id: "toolu_r1",
        name: REPORT_TOOL_FULL_NAME,
        input: { conclusion: ["架空の結論。"] },
      },
    ])

    expect(toSessionEvents(message, EXPRESSIONS)).toEqual([
      reportOfDrawn({
        toolUseId: "toolu_r1",
        conclusion: "架空の結論。",
        argumentChars: { total: 25, fields: { conclusion: 10 } },
      }),
    ])
  })

  it("report の task は ID・作業の名前・終わり方が揃っていれば運び、崩れていれば none に畳む", () => {
    const tasks = [
      { id: "X-7", name: "架空の作業", outcome: "stopped" },
      { id: "X-7", name: "架空の作業", outcome: "架空の終わり方" },
      { id: "X-7", outcome: "finished" },
    ].map((task) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          {
            type: "tool_use",
            id: "toolu_r1",
            name: REPORT_TOOL_FULL_NAME,
            input: { conclusion: ["架空の結論。"], task },
          },
        ]),
        EXPRESSIONS,
      )
      return event?.kind === "report" ? event.task : undefined
    })

    expect(tasks).toEqual([
      { kind: "task", id: "X-7", name: "架空の作業", outcome: "stopped", genre: "unspecified" },
      { kind: "none" },
      { kind: "none" },
    ])
  })

  it("サブエージェントの report の呼び出しは捨てる（レポートにもツールの開始にもしない）", () => {
    const message = assistantMessageWithoutUuid(
      [
        {
          type: "tool_use",
          id: "toolu_r1",
          name: REPORT_TOOL_FULL_NAME,
          input: { conclusion: ["架空の結論。"] },
        },
      ],
      "toolu_agent",
    )

    expect(toSessionEvents(message, EXPRESSIONS)).toEqual([])
  })

  it.each([[42], ["架空の結論。"], [["架空の1文目。", 42]]])(
    "conclusion が文字列の配列・省略のどちらでもない report（%j）はレポートにせず、字数だけの report-malformed にする",
    (conclusion) => {
      const input = { conclusion, body: "架空の本文" }
      const message = assistantMessageWithoutUuid([
        { type: "tool_use", id: "toolu_r1", name: REPORT_TOOL_FULL_NAME, input },
      ])

      expect(toSessionEvents(message, EXPRESSIONS)).toEqual([
        {
          kind: "report-malformed",
          toolUseId: "toolu_r1",
          argumentChars: reportArgumentCharsOf(input),
        },
      ])
    },
  )

  it.each([
    {
      conclusion: ["架空の1文目。", "架空の2文目。"],
      joined: "架空の1文目。架空の2文目。",
      chars: [6, 6],
    },
    {
      conclusion: ["画面に「保存しました。」と出るようにした。", "Fixed the parser. Tests pass."],
      joined: "画面に「保存しました。」と出るようにした。Fixed the parser. Tests pass.",
      chars: [20, 29],
    },
  ])(
    "conclusion の配列は連結し、要素ごとの字数を持つ: $joined",
    ({ conclusion, joined, chars }) => {
      const [event] = toSessionEvents(
        assistantMessageWithoutUuid([
          { type: "tool_use", id: "toolu_r1", name: REPORT_TOOL_FULL_NAME, input: { conclusion } },
        ]),
        EXPRESSIONS,
      )

      expect(
        event?.kind === "report"
          ? { conclusion: event.conclusion, chars: event.conclusionSentenceChars }
          : undefined,
      ).toEqual({ conclusion: joined, chars })
    },
  )

  it("conclusion を省いた report は、結論が空のレポートにする（引き継ぎは後ろのフェーズが埋める）", () => {
    const message = assistantMessageWithoutUuid([
      {
        type: "tool_use",
        id: "toolu_r1",
        name: REPORT_TOOL_FULL_NAME,
        input: { favor: "架空のお願い" },
      },
    ])

    expect(toSessionEvents(message, EXPRESSIONS)).toEqual([
      reportOfDrawn({
        toolUseId: "toolu_r1",
        argumentChars: reportArgumentCharsOf({ favor: "架空のお願い" }),
        conclusion: "",
        conclusionSentenceChars: [],
        favor: "架空のお願い",
      }),
    ])
  })

  /** `report` などの呼び出しの塊が開いた断片（`includePartialMessages`）。 */
  function toolUseStarted(name: string, parentToolUseId: string | null) {
    return {
      type: "stream_event",
      parent_tool_use_id: parentToolUseId,
      event: {
        type: "content_block_start",
        index: 1,
        content_block: { type: "tool_use", id: "toolu_r1", name, input: {} },
      },
    }
  }

  it("メインの report の呼び出しの塊が開いたら、書き始めた合図にする（立ち絵の「書いている」）", () => {
    expect(toSessionEvents(toolUseStarted(REPORT_TOOL_FULL_NAME, null), EXPRESSIONS)).toEqual([
      { kind: "report-drafting", toolUseId: "toolu_r1" },
    ])
  })

  it("サブエージェントの report や、ほかのツールの塊が開いても合図にしない", () => {
    expect(
      toSessionEvents(toolUseStarted(REPORT_TOOL_FULL_NAME, "toolu_agent"), EXPRESSIONS),
    ).toEqual([])
    expect(toSessionEvents(toolUseStarted("Read", null), EXPRESSIONS)).toEqual([])
  })

  it("report の引数の断片（input_json_delta）は運ばない", () => {
    const delta = {
      type: "stream_event",
      parent_tool_use_id: null,
      event: {
        type: "content_block_delta",
        index: 1,
        delta: { type: "input_json_delta", partial_json: '{"conclusion":"架空' },
      },
    }

    expect(toSessionEvents(delta, EXPRESSIONS)).toEqual([])
  })
})
