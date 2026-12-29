import { describe, expect, it } from "vitest"

import type { A2uiReportComponent } from "../../../src/shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../src/shared/report/a2ui-report-outline.ts"
import { reportFigureOf, reportOutline } from "../../../src/shared/report/report-outline.ts"

function note(id: string): A2uiReportComponent {
  return { id, component: "Note", tone: "info", text: "架空の一文", fold: "", aside: "" }
}

function paragraph(id: string): A2uiReportComponent {
  return { id, component: "Paragraph", text: "架空の本文", fold: "", aside: "" }
}

function report(
  fields: Partial<Pick<A2uiReportPart<"Report">, "figure" | "retrospective">>,
  children: readonly string[],
): A2uiReportComponent {
  return { id: "root", component: "Report", children: [...children], ...fields }
}

function idsOf(leaves: readonly { readonly id: string }[]): readonly string[] {
  return leaves.map((leaf) => leaf.id)
}

describe("reportFigureOf", () => {
  it("図の内容部品があれば、その種類を返す", () => {
    const figure: A2uiReportComponent = {
      id: "f1",
      component: "Mermaid",
      title: "架空の図",
      source: "flowchart TD\n  A --> B",
      fold: "",
      aside: "",
    }
    expect(reportFigureOf([report({ figure: "f1" }, []), figure])).toEqual({ kind: "mermaid" })
  })

  it("Compare は前後でも対等でも compare として返す", () => {
    const compare = (relation: "versus" | "before-after"): A2uiReportComponent => ({
      id: "f1",
      component: "Compare",
      title: "架空の見比べ",
      relation,
      sides: [
        { heading: "", kind: "image", path: "架空/a.png" },
        { heading: "", kind: "image", path: "架空/b.png" },
      ],
      fold: "",
      aside: "",
    })

    expect(reportFigureOf([report({ figure: "f1" }, []), compare("before-after")])).toEqual({
      kind: "compare",
    })
    expect(reportFigureOf([report({ figure: "f1" }, []), compare("versus")])).toEqual({
      kind: "compare",
    })
  })

  it.each([
    ["印なし", [undefined, undefined], false],
    ["推奨の印", ["recommend", undefined], false],
    ["採否の印", ["adopt", "reject"], true],
  ] as const)(
    "選択肢の比較は、%sの案なら decided が %s の optionCompare を返す",
    (_, verdicts, decided) => {
      const optionCompare: A2uiReportComponent = {
        id: "f1",
        component: "OptionCompare",
        title: "架空の2案",
        options: verdicts.map((verdict, index) => ({
          name: `架空の案${String(index + 1)}`,
          summary: "架空の要旨",
          picture: "",
          ...(verdict === undefined ? {} : { verdict }),
        })),
        criteria: [{ name: "架空の観点", values: ["架空の値", "架空の値"] }],
        fold: "",
        aside: "",
      }

      expect(reportFigureOf([report({ figure: "f1" }, []), optionCompare])).toEqual({
        kind: "optionCompare",
        decided,
      })
    },
  )

  it("決定の一覧は種類だけの decisions を返す", () => {
    const decisions: A2uiReportComponent = {
      id: "f1",
      component: "Decisions",
      title: "架空の決定",
      items: [
        {
          topic: "架空の論点",
          adopted: { mark: "", name: "架空の決定" },
          reason: "架空の理由",
          by: "writer",
          rejected: [],
        },
      ],
      fold: "",
      aside: "",
    }

    expect(reportFigureOf([report({ figure: "f1" }, []), decisions])).toEqual({
      kind: "decisions",
    })
  })

  it("figureNone は理由つきの none を返す", () => {
    const root: A2uiReportComponent = {
      id: "root",
      component: "Report",
      children: [],
      figureNone: "short-answer",
    }
    expect(reportFigureOf([root])).toEqual({
      kind: "none",
      reason: "short-answer",
    })
  })

  it("どちらも無ければ unrecorded の none を返す", () => {
    expect(reportFigureOf([report({}, [])])).toEqual({ kind: "none", reason: "unrecorded" })
    expect(reportFigureOf([])).toEqual({ kind: "none", reason: "unrecorded" })
  })

  describe("スライドで組んだ本文", () => {
    const slides = (visual?: A2uiReportComponent): readonly A2uiReportComponent[] => [
      report({}, ["s1", "s2"]),
      {
        id: "s1",
        component: "Slide",
        heading: "架空の見出し1",
        text: "p1",
        ...(visual === undefined ? {} : { visual: visual.id }),
      },
      { id: "s2", component: "Slide", heading: "架空の見出し2", visual: "m2" },
      paragraph("p1"),
      {
        id: "m2",
        component: "Mermaid",
        title: "架空の図",
        source: "sequenceDiagram\n  A->>B: hi",
        fold: "",
        aside: "",
      },
      ...(visual === undefined ? [] : [visual]),
    ]

    it("1枚目の visual が図の部品なら、その種類を返し、outline の主役の図には入れない", () => {
      const figure: A2uiReportComponent = {
        id: "v1",
        component: "Mermaid",
        title: "架空の図",
        source: "sequenceDiagram\n  B->>C: hi",
        fold: "",
        aside: "",
      }

      expect(reportFigureOf(slides(figure))).toEqual({ kind: "mermaid" })
      expect(reportOutline(slides(figure)).figure).toEqual([])
    })

    const table: A2uiReportComponent = {
      id: "v1",
      component: "Table",
      title: "架空の表",
      columns: ["名前", "値"],
      rows: [["甲", "1"]],
      rest: "",
      legend: [],
      fold: "",
      aside: "",
    }
    const heatTable: A2uiReportComponent = { ...table, heat: { from: 1, to: 1 } }

    it("1枚目の visual が heat の無い表か、visual が無ければ、2枚目に図があっても unrecorded の none を返す", () => {
      expect(reportFigureOf(slides(table))).toEqual({ kind: "none", reason: "unrecorded" })
      expect(reportFigureOf(slides())).toEqual({ kind: "none", reason: "unrecorded" })
    })

    it("1枚目の visual が heat つきの表なら table を返す", () => {
      expect(reportFigureOf(slides(heatTable))).toEqual({ kind: "table" })
    })

    it("heat つきの表でも、Report の figure に置いたものは主役に数えない", () => {
      expect(reportFigureOf([report({ figure: "v1" }, []), heatTable])).toEqual({
        kind: "none",
        reason: "unrecorded",
      })
    })
  })
})

describe("reportOutline", () => {
  it("根が無ければ空", () => {
    expect(reportOutline([note("n1")])).toEqual({ sections: [], figure: [], retrospective: [] })
  })

  it("節ごとに内容部品を並び順で返す", () => {
    const outline = reportOutline([
      report({}, ["s1", "s2"]),
      { id: "s1", component: "Section", heading: "架空の見出し", children: ["p1", "n1"] },
      { id: "s2", component: "Section", heading: "架空の別の見出し", children: ["p2"] },
      paragraph("p1"),
      note("n1"),
      paragraph("p2"),
    ])

    expect(outline.sections.map((section) => section.kind)).toEqual(["section", "section"])
    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["p1", "n1"])
    expect(idsOf(outline.sections[1]?.leaves ?? [])).toEqual(["p2"])
  })

  it("配置の部品の入れ子の中の内容部品は、外側の節へ並び順に平らに入る", () => {
    const outline = reportOutline([
      report({}, ["s1"]),
      { id: "s1", component: "Section", heading: "架空の見出し", children: ["p1", "row", "p2"] },
      { id: "row", component: "Row", children: ["n1", "col"] },
      { id: "col", component: "Column", children: ["n2"] },
      paragraph("p1"),
      paragraph("p2"),
      note("n1"),
      note("n2"),
    ])

    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["p1", "n1", "n2", "p2"])
  })

  it("入れ子の Section の内容部品は、外側の節へ入り、根の子の内容部品は見出しの無いセクションになる", () => {
    const outline = reportOutline([
      report({}, ["s", "lone"]),
      { id: "s", component: "Section", heading: "架空の節", children: ["inner", "missing"] },
      { id: "inner", component: "Section", heading: "架空の内側", children: ["p"] },
      paragraph("p"),
      paragraph("lone"),
    ])

    expect(outline.sections.map((section) => section.kind)).toEqual(["section", "loose"])
    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["p"])
    expect(idsOf(outline.sections[1]?.leaves ?? [])).toEqual(["lone"])
  })

  it("Slide は見出しつきの節になり、内容部品は visual → text → details の順に並ぶ", () => {
    const outline = reportOutline([
      report({}, ["sl"]),
      {
        id: "sl",
        component: "Slide",
        heading: "架空の1枚目の結論",
        details: ["d"],
        text: "t",
        visual: "v",
      },
      paragraph("d"),
      paragraph("t"),
      note("v"),
    ])

    expect(outline.sections.map((section) => section.kind)).toEqual(["section"])
    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["v", "t", "d"])
  })

  it("Section でない根の子は、内容部品が残るときだけ見出しの無いセクションになる", () => {
    const outline = reportOutline([
      report({}, ["row", "empty"]),
      { id: "row", component: "Row", children: ["n1"] },
      { id: "empty", component: "Row", children: [] },
      note("n1"),
    ])

    expect(outline.sections).toHaveLength(1)
    expect(outline.sections[0]?.kind).toBe("loose")
    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["n1"])
  })

  it("figure と retrospective.blocks の内容部品を欄ごとに返す", () => {
    const outline = reportOutline([
      report(
        {
          figure: "f1",
          retrospective: { summary: "架空の結果", drafts: [], blocks: ["r1", "row"] },
        },
        ["s1"],
      ),
      { id: "s1", component: "Section", heading: "架空の見出し", children: ["p1"] },
      { id: "row", component: "Row", children: ["r2"] },
      paragraph("p1"),
      paragraph("f1"),
      paragraph("r1"),
      paragraph("r2"),
    ])

    expect(idsOf(outline.figure)).toEqual(["f1"])
    expect(idsOf(outline.retrospective)).toEqual(["r1", "r2"])
  })

  it("辿れない参照と循環は飛ばす", () => {
    const outline = reportOutline([
      report({ figure: "missing" }, ["s1", "gone"]),
      { id: "s1", component: "Section", heading: "架空の見出し", children: ["row", "p1"] },
      { id: "row", component: "Row", children: ["row"] },
      paragraph("p1"),
    ])

    expect(outline.figure).toEqual([])
    expect(idsOf(outline.sections[0]?.leaves ?? [])).toEqual(["p1"])
  })
})
