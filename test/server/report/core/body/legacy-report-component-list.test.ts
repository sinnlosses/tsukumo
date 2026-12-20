import { entries, omit } from "remeda"
import { describe, expect, it } from "vitest"

import { legacyReportComponents } from "../../../../../src/server/report/core/body/legacy-report-component-list.ts"
import { a2uiStructureFaults } from "../../../../../src/server/report/core/rules/structure.ts"
import {
  a2uiReportComponentSchema,
  LEAF_COMPONENT_KINDS,
} from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PART_EXAMPLES } from "../../../../../src/shared/report/part-example-list.ts"

const text = (value: string): unknown => ({ kind: "text", text: value })

const CURRENT_LEAF_BLOCKS = entries(LEAF_COMPONENT_KINDS).map(([component, kind]) => ({
  component,
  block: { kind, ...omit(PART_EXAMPLES[component][0], ["id", "component"]) },
}))

const LEGACY_BEFORE_AFTER = {
  kind: "beforeAfter",
  title: "架空の前後",
  before: { kind: "points", points: ["架空の1行"] },
  after: { kind: "image", path: "架空/after.png" },
}

const kindsOf = (components: readonly Readonly<Record<string, unknown>>[]): readonly unknown[] =>
  components.map((part) => part.component)

describe("legacyReportComponents", () => {
  it("構造の規約に外れず、全部の部品がカタログに受理される", () => {
    const result = legacyReportComponents({
      conclusion: "架空の結論。",
      sections: [{ heading: "架空の節", blocks: [text("甲"), text("乙")] }],
    })

    expect(result).toBeDefined()
    const components = result?.components ?? []
    expect(a2uiStructureFaults(components, "sections")).toEqual([])
    expect(components.every((part) => a2uiReportComponentSchema.safeParse(part).success)).toBe(true)
    expect(components[0]).toMatchObject({
      id: "root",
      component: "Report",
      conclusion: ["架空の結論。"],
      children: ["section-1"],
    })
  })

  it("今の内容部品の塊は落ちずに同名の部品に写り、旧い beforeAfter は Compare になり、fold と aside も残る", () => {
    const result = legacyReportComponents({
      sections: [
        { heading: "", blocks: [{ kind: "text", text: "甲", fold: "畳み", aside: "欄外注" }] },
      ],
    })
    expect(result?.components[2]).toMatchObject({
      component: "Paragraph",
      text: "甲",
      fold: "畳み",
      aside: "欄外注",
    })

    const leafResult = legacyReportComponents({
      sections: [
        {
          heading: "",
          blocks: [...CURRENT_LEAF_BLOCKS.map(({ block }) => block), LEGACY_BEFORE_AFTER],
        },
      ],
    })
    const leafComponents = (leafResult?.components ?? []).slice(2)
    expect(leafComponents.map((part) => part.component)).toEqual([
      ...CURRENT_LEAF_BLOCKS.map(({ component }) => component),
      "Compare",
    ])
    expect(leafResult?.unknownBlockCount).toBe(0)
  })

  it("row は Row、panel は Card と Column に写り、題は先頭の Paragraph になる", () => {
    const result = legacyReportComponents({
      sections: [
        {
          heading: "架空の節",
          blocks: [
            { kind: "row", blocks: [text("甲"), text("乙")] },
            { kind: "panel", title: "架空の枠", blocks: [text("丙")] },
          ],
        },
      ],
    })
    const components = result?.components ?? []

    expect(kindsOf(components)).toEqual([
      "Report",
      "Section",
      "Row",
      "Paragraph",
      "Paragraph",
      "Card",
      "Column",
      "Paragraph",
      "Paragraph",
    ])
    expect(components.find((part) => part.component === "Column")).toMatchObject({
      children: ["section-1-2-title", "section-1-2-1"],
    })
    expect(components.find((part) => part.id === "section-1-2-title")).toMatchObject({
      text: "架空の枠",
    })
  })

  it("figure は Report.figure に、図なしの理由は figureNone に写る", () => {
    const figure = legacyReportComponents({
      figure: { kind: "graph", direction: "LR", source: "架空のA -> 架空のB: 渡す" },
      sections: [{ heading: "", blocks: [text("甲")] }],
    })
    expect(figure?.components[0]).toMatchObject({ figure: "figure" })
    expect(figure?.components.find((part) => part.id === "figure")).toMatchObject({
      component: "Graph",
    })
    expect(a2uiStructureFaults(figure?.components ?? [], "sections")).toEqual([])

    const none = legacyReportComponents({
      figure: { kind: "none", reason: "short-answer" },
      sections: [{ heading: "", blocks: [text("甲")] }],
    })
    expect(none?.components[0]).toMatchObject({ figureNone: "short-answer" })
  })

  it("振り返りの部品は Report.retrospective.blocks が指す部品になる", () => {
    const result = legacyReportComponents({
      retrospective: {
        summary: "架空の結果",
        blocks: [{ kind: "code", language: "ts", source: "const a = 1" }],
      },
      sections: [{ heading: "", blocks: [text("甲")] }],
    })
    const components = result?.components ?? []

    expect(components[0]).toMatchObject({
      retrospective: { summary: "架空の結果", blocks: ["retrospective-1"] },
    })
    expect(components.find((part) => part.id === "retrospective-1")).toMatchObject({
      component: "Code",
    })
    expect(a2uiStructureFaults(components, "sections")).toEqual([])
  })

  it("body は今の読みで塊にして写り、散文は Markdown の部品になる", () => {
    const result = legacyReportComponents({
      body: "架空の散文\n\n```table 架空の表\n| 甲 | 乙 |\n| - | - |\n| 1 | 2 |\n```\n\n```code\n壊れた\n```",
    })
    const components = result?.components ?? []

    expect(kindsOf(components).slice(1)).toEqual(["Section", "Markdown", "Table", "Code"])
    expect(result?.brokenFenceCount).toBe(1)
    expect(a2uiStructureFaults(components, "sections")).toEqual([])
  })

  it("知らない種類の塊は失って数え、節が残らなければ undefined", () => {
    expect(
      legacyReportComponents({ sections: [{ heading: "", blocks: [{ kind: "unknown" }] }] }),
    ).toBeUndefined()
    expect(legacyReportComponents({ body: "  " })).toBeUndefined()
    const result = legacyReportComponents({
      sections: [{ heading: "", blocks: [text("甲"), { kind: "unknown" }] }],
    })
    expect(result?.unknownBlockCount).toBe(1)
  })

  it("conclusion が文字列でも配列でもなければ undefined", () => {
    expect(
      legacyReportComponents({
        conclusion: 3,
        sections: [{ heading: "", blocks: [text("甲")] }],
      }),
    ).toBeUndefined()
  })
})
