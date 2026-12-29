import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { ReportDraft } from "../../../../../../src/server/report/core/rules/draft.ts"
import {
  reportRejectionText,
  reportViolations,
} from "../../../../../../src/server/report/core/rules/report-violation.ts"
import {
  a2uiReportComponentSchema,
  type RecordedReportFigure,
} from "../../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { LeafComponent } from "../../../../../../src/shared/report/report-block.ts"
import type { FigurePreference } from "../../../../../../src/shared/session/session-default.ts"
import { reportInput } from "../../../../../fixture/a2ui-report.ts"
import { mermaid, reportDraftText } from "../../../../../fixture/report-draft-block.ts"
import { reportDraft } from "../../../../../fixture/report-event.ts"

const tableOf = (rows: readonly (readonly string[])[]): LeafComponent => ({
  kind: "table",
  title: "架空の表",
  columns: ["名前", "値"],
  rows: rows.map((row) => [...row]),
  rest: "",
  legend: [],
  fold: "",
  aside: "",
})

const orderedOf = (count: number): LeafComponent => ({
  kind: "list",
  style: "ordered",
  items: Array.from({ length: count }, (_, index) => ({
    label: "",
    text: `架空の手順${String(index + 1)}`,
    done: false,
    source: "",
    branch: "",
    branchTone: "warn",
  })),
  fold: "",
  aside: "",
})

const NAME_TABLE = tableOf([
  ["甲", "乙へ"],
  ["乙", "丙へ"],
  ["丙", "終わり"],
])

const NUMBER_TABLE = tableOf([
  ["甲", "12件"],
  ["乙", "3.5s"],
  ["丙", "40%"],
])

const LONG_PROSE = reportDraftText("架空の説明の文。".repeat(60))

const draftOf = (
  sections: readonly (readonly LeafComponent[])[],
  options: {
    readonly preference?: FigurePreference
    readonly figure?: RecordedReportFigure
  } = {},
): ReportDraft =>
  reportDraft({
    figurePreference: options.preference ?? "chart",
    figure: options.figure ?? { kind: "none", reason: "no-shape" },
    sections: sections.map((blocks, index) => ({
      heading: `架空の見出し${String(index)}`,
      blocks,
    })),
  })

const escapeOf = (report: ReportDraft) =>
  reportViolations(report).find((violation) => violation.kind === "figure-escape")

describe("図への逃げ（figure-escape）", () => {
  it("図派で図が無いと、3行以上の表・3項目以上の番号つきの手順・流れの部品・長い文を材料として位置つきで数える", () => {
    const report = draftOf([
      [NAME_TABLE, orderedOf(3)],
      [mermaid("sequenceDiagram\n  A->>B: hi"), LONG_PROSE],
    ])

    expect(escapeOf(report)).toEqual({
      kind: "figure-escape",
      count: 4,
      faults: [
        { material: "table", section: 1, part: 1 },
        { material: "steps", section: 1, part: 2 },
        { material: "shape", section: 2, part: 1 },
        { material: "prose", section: 2 },
      ],
      reportBodyForm: "sections",
    })
  })

  it("2列目より右がどの行も数の表は、数の列がある表として見分ける", () => {
    expect(escapeOf(draftOf([[NUMBER_TABLE]]))?.faults).toEqual([
      { material: "number-table", section: 1, part: 1 },
    ])
  })

  it("2行の表・2項目の手順・短い文は材料にしない", () => {
    const report = draftOf([
      [
        tableOf([
          ["甲", "1"],
          ["乙", "2"],
        ]),
        orderedOf(2),
        reportDraftText("架空の短い説明。"),
      ],
    ])

    expect(escapeOf(report)).toBeUndefined()
  })

  it("図を置いていれば、材料があっても差し戻さない", () => {
    const report = draftOf([[NAME_TABLE, LONG_PROSE]], {
      figure: {
        kind: "mermaid",
        title: "",
        source: "sequenceDiagram\n  A->>B: hi",
        fold: "",
        aside: "",
      },
    })

    expect(escapeOf(report)).toBeUndefined()
  })

  it("図派の既定でも、主役の欄に選択肢の比較を置いていれば、3行以上の表をセクションに置いても差し戻さない", () => {
    const components = reportInput({
      sections: [{ heading: "架空の見出し", blocks: [NAME_TABLE] }],
      figure: {
        kind: "optionCompare",
        title: "架空の2案",
        options: [
          { name: "架空の案A", summary: "架空の要旨", verdict: "recommend" },
          { name: "架空の案B", summary: "架空の要旨" },
        ],
        criteria: [{ name: "架空の観点", values: ["架空の値", "架空の値"] }],
      },
    }).components
    const report = reportDraft({
      figurePreference: "chart",
      components: z.array(a2uiReportComponentSchema).parse(components),
    })

    expect(escapeOf(report)).toBeUndefined()
  })

  it("文派の既定では、図が無く材料があっても差し戻さない", () => {
    expect(escapeOf(draftOf([[NAME_TABLE]], { preference: "text" }))).toBeUndefined()
  })

  it("差し戻し文は、材料の位置と、当たった材料の直し方だけを言い、図の配置先を名指す", () => {
    const violation = escapeOf(draftOf([[NUMBER_TABLE], [LONG_PROSE]]))
    const text = reportRejectionText(violation === undefined ? [] : [violation])

    expect(text).toContain(
      "1個目のセクションの1個目の部品が数の列がある3行以上の `Table`・2個目のセクションが400字以上の文",
    )
    expect(text).toContain("`Chart`")
    expect(text).toContain("言っている中身の形")
    expect(text).toContain("`Report` の `figure`")
    expect(text).toContain("`figureNone` を書いても、この材料が残るかぎり通過しない")
    expect(text).not.toContain("番号つきの手順は")
    expect(text).not.toContain("架空の説明の文")
  })
})

describe("スライドで組んだ本文の図への逃げ", () => {
  const slidesDraftOf = (firstVisual: Readonly<Record<string, unknown>>): ReportDraft =>
    reportDraft({
      figurePreference: "chart",
      reportBodyForm: "slides",
      components: z.array(a2uiReportComponentSchema).parse([
        { id: "root", component: "Report", children: ["s1", "s2"] },
        { id: "s1", component: "Slide", heading: "架空の見出し1", visual: "v1", text: "p1" },
        { id: "s2", component: "Slide", heading: "架空の見出し2", visual: "m2" },
        { id: "v1", ...firstVisual },
        { id: "p1", component: "Paragraph", text: "架空の本文" },
        {
          id: "m2",
          component: "Mermaid",
          title: "架空の流れ",
          source: "sequenceDiagram\n  A->>B: hi",
        },
      ]),
    })
  const NAME_TABLE_PART = {
    component: "Table",
    title: "架空の表",
    columns: ["名前", "値"],
    rows: [
      ["甲", "乙へ"],
      ["乙", "丙へ"],
      ["丙", "終わり"],
    ],
  }

  it("1枚目のスライドの visual が図の部品なら、ほかのスライドに材料があっても差し戻さない", () => {
    const report = slidesDraftOf({
      component: "Mermaid",
      title: "架空の図",
      source: "sequenceDiagram\n  B->>C: hi",
    })

    expect(escapeOf(report)).toBeUndefined()
  })

  it("1枚目のスライドの visual が手順なら、図を主に読む設定でも差し戻さない", () => {
    const report = slidesDraftOf({
      component: "Procedure",
      steps: [{ title: "架空の手順1" }, { title: "架空の手順2" }],
    })

    expect(escapeOf(report)).toBeUndefined()
  })

  it("1枚目のスライドの visual が表なら、その表も材料に数え、差し戻し文はスライドの位置と visual を名指して figureNone を言わない", () => {
    const violation = escapeOf(slidesDraftOf(NAME_TABLE_PART))
    const text = reportRejectionText(violation === undefined ? [] : [violation])

    expect(violation?.faults).toEqual([
      { material: "table", section: 1, part: 1 },
      { material: "shape", section: 2, part: 1 },
    ])
    expect(text).toContain(
      "1枚目のスライドの1個目の部品が3行以上の `Table`・2枚目のスライドの1個目の部品が流れ・前後を描く部品",
    )
    expect(text).toContain(
      "1枚目のスライドの `visual` に図を置く（図を置いたスライドを1枚目へ移してもよい）",
    )
    expect(text).toContain("その部品をそのまま1枚目のスライドの `visual` へ移す")
    expect(text).not.toContain("figureNone")
    expect(text).not.toContain("`figure`")
    expect(text).not.toContain("セクション")
  })

  const GRID_TABLE_PART = {
    component: "Table",
    title: "架空の時間帯ごとの件数",
    columns: ["時間帯", "月", "火"],
    rows: [
      ["朝", "3", "5"],
      ["昼", "8", "2"],
      ["夜", "1", "9"],
    ],
  }

  it("1枚目のスライドの visual が heat つきの表なら、差し戻さない", () => {
    expect(
      escapeOf(slidesDraftOf({ ...GRID_TABLE_PART, heat: { from: 1, to: 2 } })),
    ).toBeUndefined()
  })

  it("heat の無い数の表は差し戻し、heat を付けて1枚目の visual に置く直し方を言う", () => {
    const violation = escapeOf(slidesDraftOf(GRID_TABLE_PART))

    expect(violation?.faults).toContainEqual({ material: "number-table", section: 1, part: 1 })
    expect(reportRejectionText(violation === undefined ? [] : [violation])).toContain(
      "`heat` を付けて1枚目のスライドの `visual` に置けば図とみなす",
    )
  })
})
