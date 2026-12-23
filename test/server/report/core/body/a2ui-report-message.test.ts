import { describe, expect, it } from "vitest"

import { a2uiReportInput } from "../../../../../src/server/report/core/body/a2ui-report-message.ts"
import { reportEvents } from "../../../../../src/server/session-driver/core/message/sdk-report-message.ts"
import type { ReportCalledEvent } from "../../../../../src/shared/session/session-event.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const paragraph = (id: string, text: string) => ({ id, component: "Paragraph", text })

const TABLE = {
  id: "tbl",
  component: "Table",
  title: "架空の表",
  columns: ["項目", "数"],
  rows: [["架空", "1"]],
}

// 正しい一覧。節 2 つ（1 つ目は `Grid` の中に `Tabs`）、図と振り返りの根拠が内容部品を参照する。
const COMPONENTS = [
  {
    id: "root",
    component: "Report",
    conclusion: ["架空の結論。"],
    figure: "fig",
    retrospective: { summary: "架空の振り返り。", blocks: ["retro"] },
    favor: "架空のお願い",
    closing: { text: "架空の締め", expression: "default" },
    sessionRemaining: "架空の残り",
    children: ["sec-1", "sec-2"],
  },
  { id: "sec-1", component: "Section", heading: "架空の節", children: ["row", "p-1"] },
  { id: "row", component: "Grid", children: ["card", "tbl"] },
  { id: "card", component: "Tabs", tabs: [{ title: "架空の題", child: "p-2" }] },
  paragraph("p-1", "架空の一つ目。"),
  paragraph("p-2", "架空の二つ目。"),
  TABLE,
  { id: "sec-2", component: "Section", heading: "架空の節2", children: ["p-3"] },
  paragraph("p-3", "架空の三つ目。"),
  { id: "fig", component: "Graph", direction: "LR", source: "架空のA -> 架空のB: 渡す" },
  paragraph("retro", "架空の根拠。"),
]

describe("a2uiReportInput の見比べの部品", () => {
  const root = {
    id: "root",
    component: "Report",
    conclusion: ["架空の結論。"],
    figure: "fig",
    children: ["sec"],
  }

  it("Compare は relation を省くと versus として受ける", () => {
    const { components, droppedCount } = a2uiReportInput([
      root,
      { id: "sec", component: "Section", heading: "", children: ["fig"] },
      {
        id: "fig",
        component: "Compare",
        title: "架空の見比べ",
        sides: [
          { heading: "架空の案A", kind: "points", points: ["架空の1行"] },
          { heading: "架空の案B", kind: "image", path: "架空/b.png" },
        ],
      },
    ])

    expect(droppedCount).toBe(0)
    expect(components.find((part) => part.id === "fig")).toMatchObject({
      relation: "versus",
      sides: [
        { heading: "架空の案A", kind: "points", points: ["架空の1行"] },
        { heading: "架空の案B", kind: "image", path: "架空/b.png" },
      ],
    })
  })
})

describe("a2uiReportInput", () => {
  it("部品の形に合わない要素は落として数える", () => {
    const { components, droppedCount } = a2uiReportInput([
      ...COMPONENTS,
      { id: "x", component: "Banner" },
    ])

    expect(droppedCount).toBe(1)
    expect(components).toHaveLength(COMPONENTS.length)
  })

  it("根の sources は components の Report に残る", () => {
    const [root, ...rest] = COMPONENTS
    const sources = [{ id: "s1", title: "架空の出典", url: "https://example.com/a" }]
    const { components, droppedCount } = a2uiReportInput([{ ...root, sources }, ...rest])

    expect(droppedCount).toBe(0)
    expect(components.find((part) => part.component === "Report")).toMatchObject({ sources })
  })
})

describe("reportEvents の a2ui の版", () => {
  it("受けた一覧が components に入り、欄ごとの字数は根の props と部品から数える", () => {
    const report = reportOf(COMPONENTS)
    const part = (id: string) => report.components.find((component) => component.id === id)
    const chars = (value: unknown) => JSON.stringify(value).length

    expect(report.components).toHaveLength(COMPONENTS.length)
    expect(report.conclusion).toBe("架空の結論。")
    expect(report.favor).toBe("架空のお願い")
    expect(report.closing).toMatchObject({ text: "架空の締め" })
    expect(report.argumentChars.fields).toEqual({
      conclusion: chars(["架空の結論。"]),
      favor: chars("架空のお願い"),
      closing: chars({ text: "架空の締め", expression: "default" }),
      sessionRemaining: chars("架空の残り"),
      figure: chars(part("fig")),
      retrospective: chars({ summary: "架空の振り返り。", drafts: [], blocks: [part("retro")] }),
      sections: chars(["sec-1", "row", "card", "p-2", "tbl", "p-1", "sec-2", "p-3"].map(part)),
    })
    expect(report.argumentChars.total).toBe(JSON.stringify({ components: COMPONENTS }).length)
  })

  it("本文の無い根は sections を空の配列の字数で持ち、figure は figureNone の字数になる", () => {
    const report = reportOf([
      {
        id: "root",
        component: "Report",
        conclusion: ["架空の結論。"],
        figureNone: "short-answer",
        children: ["missing"],
      },
    ])

    expect(report.argumentChars.fields).toMatchObject({
      sections: 2,
      figure: JSON.stringify("short-answer").length,
    })
  })

  it("根が無ければ、欄ごとの字数は持たない", () => {
    expect(a2uiReportInput([paragraph("p", "架空の文。")]).argumentCharFields).toEqual({})
  })

  it("components が空の配列なら、部品の無いレポートとして読む", () => {
    const [report] = reportEvents(
      checkedToolUseId("toolu_a2ui"),
      { conclusion: ["架空の結論。"], components: [] },
      ["default"],
    )

    expect(report).toMatchObject({ kind: "report", conclusion: "架空の結論。", components: [] })
  })
})

function reportOf(components: readonly unknown[]): ReportCalledEvent {
  const report = reportEvents(checkedToolUseId("toolu_a2ui"), { components }, ["default"]).find(
    (event): event is ReportCalledEvent => event.kind === "report",
  )
  if (report === undefined) {
    throw new Error("report にならなかった")
  }
  return report
}
