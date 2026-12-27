import { describe, expect, it } from "vitest"

import { PART_CARD_TOOL_NAME } from "../../../../../src/server/core/tsukumo-tool-name.ts"
import {
  createReportGate,
  reportFigureDescription,
  REPORT_FIELD_DESCRIPTIONS,
  REPORT_TOOL_DESCRIPTION,
} from "../../../../../src/server/report/core/prompt/report-tool.ts"
import {
  LEAF_COMPONENT_KINDS,
  NON_DIAGRAM_PLACED_KINDS,
  PLACED_FIGURE_KINDS,
  REPORT_COMPONENT_SCHEMAS,
  REPORT_FIGURE_NONE_REASONS,
} from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { reportEvent } from "../../../../fixture/report-event.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

describe("REPORT_TOOL_DESCRIPTION", () => {
  it("MCP ツールの説明文の既定の上限（2048字）に収まり、記法は規約のセクションを指すだけ", () => {
    expect(REPORT_TOOL_DESCRIPTION.length).toBeLessThan(2048)
    expect(REPORT_TOOL_DESCRIPTION).toContain("「レポートの記法（tsukumo）」のセクション")
  })

  it("部品の欄ごとの書き方と式の書き方は載せず、部品カードを引くよう指す", () => {
    expect(REPORT_TOOL_DESCRIPTION).toContain(PART_CARD_TOOL_NAME)
    expect(REPORT_TOOL_DESCRIPTION).not.toContain("触れるレポート:")
    expect(REPORT_TOOL_DESCRIPTION).not.toContain("呼び出しの例")
  })
})

describe("report の定義の favorOptions", () => {
  it("説明つきで受け、選択肢は3つまで", () => {
    const { favorOptions } = REPORT_COMPONENT_SCHEMAS.Report.shape
    const option = { name: "架空", draft: "架空の下書き" }

    expect(REPORT_FIELD_DESCRIPTIONS.favorOptions).not.toBe("")
    expect(favorOptions.safeParse([option, option, option]).success).toBe(true)
    expect(favorOptions.safeParse([option, option, option, option]).success).toBe(false)
  })
})

describe("reportFigureDescription", () => {
  it.each(["chart", "text"] as const)(
    "%s でも、figure に置ける図の部品は種類で、図でない主役の部品は部品名ですべて名指し、none の理由は書き手に見せない",
    (preference) => {
      const description = reportFigureDescription(preference)
      const nonDiagram: ReadonlySet<string> = new Set(NON_DIAGRAM_PLACED_KINDS)
      const diagramKinds = PLACED_FIGURE_KINDS.filter((kind) => !nonDiagram.has(kind))
      const nonDiagramComponents = Object.entries(LEAF_COMPONENT_KINDS)
        .filter(([, kind]) => nonDiagram.has(kind))
        .map(([component]) => component)

      expect(nonDiagramComponents).toHaveLength(NON_DIAGRAM_PLACED_KINDS.length)
      for (const name of [...diagramKinds, ...nonDiagramComponents]) {
        expect(description).toContain(name)
      }
      for (const reason of REPORT_FIGURE_NONE_REASONS) {
        expect(description).not.toContain(reason)
      }
    },
  )

  it("text だけが図を置かない既定の文を足し、chart の文とは違う", () => {
    expect(reportFigureDescription("text")).not.toBe(reportFigureDescription("chart"))
    expect(reportFigureDescription("text")).toContain("セクションがなければ図は置かない")
    expect(reportFigureDescription("chart")).not.toContain("図は置かない")
  })

  it.each(["chart", "text"] as const)(
    "%s の文は置く条件を1度だけ言い、同じ条件に「置く」と「置かない」の両方を向けない",
    (preference) => {
      const description = reportFigureDescription(preference)

      expect(description.split("名前が3つ以上出てきてつながる")).toHaveLength(2)
      expect(description.includes("を置く:")).toBe(preference === "chart")
      expect(description.includes("置いてよい")).toBe(preference === "text")
    },
  )

  it.each(["chart", "text"] as const)(
    "%s でも、主役が数値や分岐を描かないときに Chart と Graph をセクションに添えてよいと1度だけ言う",
    (preference) => {
      const supplements = reportFigureDescription(preference)
        .split("。")
        .filter((sentence) => sentence.includes("数値や分岐を描かない"))

      expect(supplements).toHaveLength(1)
      expect(supplements[0]).toContain("Chart")
      expect(supplements[0]).toContain("Graph")
      expect(supplements[0]).toContain("セクション")
    },
  )
})

const INIT: SessionEvent = {
  kind: "session-info",
  sessionId: checkedSessionId("fake-session"),
  model: "opus",
  permissionMode: "auto",
  slashCommands: [],
  terminalSlashCommands: [],
  skillNames: [],
  agentNames: [],
}
const REPORT: SessionEvent = reportEvent({
  toolUseId: "toolu_r1",
  closing: { kind: "speech", text: "架空の締め", expression: "default" },
})
const FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
const utterance = (text: string): SessionEvent => ({ kind: "utterance", text })
const LONG_BODY = utterance("架空の本文の1行目\n架空の本文の2行目\n架空の本文の3行目")
const ONE_LINE = utterance("完了")

/** 関所に `events` を順に見せて、止まろうとしたときの判定を返す。 */
function verdictOf(
  events: readonly SessionEvent[],
  stopHookActive = false,
  nothingNewRejected: () => boolean = () => false,
  backgroundRunning: () => boolean = () => false,
) {
  const gate = createReportGate(nothingNewRejected, backgroundRunning)
  for (const event of events) {
    gate.observe(event)
  }
  return gate.verdict(stopHookActive)
}

/** 関所に `events` を順に見せて、止まろうとしたときに差し戻すかを返す。 */
function blocks(
  events: readonly SessionEvent[],
  stopHookActive = false,
  nothingNewRejected: () => boolean = () => false,
  backgroundRunning: () => boolean = () => false,
): boolean {
  return verdictOf(events, stopHookActive, nothingNewRejected, backgroundRunning).kind === "block"
}

describe("createReportGate（Stop の関所）", () => {
  it("補足メッセージのターンは、バックグラウンドの仕事が無くても report の無い本文を通し、次の依頼で戻る", () => {
    const aside: SessionEvent = { kind: "aside", text: "架空の問い", images: [], documents: [] }
    const request: SessionEvent = { kind: "request", text: "架空の依頼", images: [], documents: [] }

    expect(blocks([aside, INIT, LONG_BODY])).toBe(false)
    expect(blocks([aside, INIT, LONG_BODY, FINISHED, INIT, LONG_BODY])).toBe(true)
    expect(blocks([aside, request, INIT, LONG_BODY])).toBe(true)
  })

  it("作業のターンに届いた補足メッセージは、作業のターンの関所を外さず、続きのターンだけ通す", () => {
    const request: SessionEvent = { kind: "request", text: "架空の依頼", images: [], documents: [] }
    const aside: SessionEvent = { kind: "aside", text: "架空の問い", images: [], documents: [] }
    const resumed: SessionEvent = { kind: "turn-resumed" }
    const speech: SessionEvent = { kind: "speech", text: "架空の答え", expression: "default" }

    expect(blocks([request, INIT, aside, LONG_BODY])).toBe(true)
    expect(blocks([request, INIT, aside, LONG_BODY, FINISHED, resumed, INIT, LONG_BODY])).toBe(
      false,
    )
    expect(
      blocks([request, INIT, aside, speech, LONG_BODY, FINISHED, resumed, INIT, LONG_BODY]),
    ).toBe(true)
    expect(
      blocks([
        request,
        INIT,
        aside,
        REPORT,
        { kind: "speech", text: "架空の締め", expression: "default" },
        FINISHED,
        resumed,
        INIT,
        LONG_BODY,
      ]),
    ).toBe(false)
  })

  it("バックグラウンドの仕事が無ければ、report の無い本文は短い1行でも差し戻す", () => {
    expect(blocks([INIT, LONG_BODY])).toBe(true)
    expect(blocks([INIT, ONE_LINE])).toBe(true)
  })

  it("バックグラウンドの仕事が走っていれば、report の無い本文（委譲を待つ一言も長い本文も）を通す", () => {
    expect(
      blocks(
        [INIT, utterance("架空の委譲を待つ一言")],
        false,
        () => false,
        () => true,
      ),
    ).toBe(false)
    expect(
      blocks(
        [INIT, LONG_BODY],
        false,
        () => false,
        () => true,
      ),
    ).toBe(false)
  })

  it("本文が無い・空白と改行だけのターンは通す", () => {
    expect(blocks([INIT])).toBe(false)
    expect(blocks([INIT, utterance(" \n\n ")])).toBe(false)
  })

  it("report の前に書いた本文は数えない（通った report でターンが閉じる）", () => {
    expect(blocks([INIT, LONG_BODY, REPORT])).toBe(false)
  })

  it("stop_hook_active（差し戻したあとの続き）なら、バックグラウンドの仕事が無くても通す", () => {
    expect(blocks([INIT, LONG_BODY], true)).toBe(false)
    expect(blocks([INIT, ONE_LINE], true)).toBe(false)
  })

  it("report で渡し直させる理由で差し戻す（前のターンの report は持ち越さない）", () => {
    expect(verdictOf([INIT, REPORT, FINISHED, INIT, LONG_BODY])).toEqual({
      kind: "block",
      reason: expect.stringContaining("`report` ツール（`mcp__tsukumo__report`）で渡し直す"),
    })
  })

  it("ターンの頭（init）と終わり（turn-finished）で前のターンの本文を持ち越さない", () => {
    expect(blocks([INIT, LONG_BODY, INIT])).toBe(false)
    expect(blocks([INIT, LONG_BODY, FINISHED])).toBe(false)
  })

  it("新しい事実が無い差し戻しがあったターンでは、バックグラウンドの仕事が無くても通す", () => {
    expect(blocks([INIT, LONG_BODY], false, () => true)).toBe(false)
    expect(blocks([INIT, ONE_LINE], false, () => true)).toBe(false)
  })
})
