import { describe, expect, it } from "vitest"

import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import { draft, reportDraftText } from "../../../../fixture/report-draft-block.ts"
import { reportDraft } from "../../../../fixture/report-event.ts"
import { usageEntryOfBlocks } from "../../../../fixture/report-usage-entry.ts"

const info = (): LeafComponent => ({
  kind: "note",
  tone: "info",
  text: "架空の一文。",
  fold: "",
  aside: "",
})

describe("配置の部品の中と外で同じ並べ方の判定", () => {
  describe("隣り合う note", () => {
    it("節に縦に続く note", () => {
      const violation = reportViolations(draft([info(), info()])).find(
        (candidate) => candidate.kind === "crowded-notes",
      )

      expect(violation?.count).toBe(1)
    })

    it.each([
      ["Section[Note, Row[Note, Note]]", ["row"], 2],
      ["Section[Note, Card[Column[Note]]]", ["card"], 1],
    ] as const)("a2ui の入力 %s は平らな並びのとおりに数える", (_, [layout], expected) => {
      const note = (id: string): A2uiReportComponent => ({
        id,
        component: "Note",
        tone: "info",
        text: "架空の一文。",
        fold: "",
        aside: "",
      })
      const placed: readonly A2uiReportComponent[] =
        layout === "row"
          ? [{ id: "layout", component: "Row", children: ["n2", "n3"] }, note("n2"), note("n3")]
          : [
              { id: "layout", component: "Card", child: "column" },
              { id: "column", component: "Column", children: ["n2"] },
              note("n2"),
            ]
      const components: readonly A2uiReportComponent[] = [
        { id: "root", component: "Report", children: ["section"] },
        { id: "section", component: "Section", heading: "", children: ["n1", "layout"] },
        note("n1"),
        ...placed,
      ]

      const violation = reportViolations(reportDraft({ components })).find(
        (candidate) => candidate.kind === "crowded-notes",
      )

      expect(violation?.count).toBe(expected)
    })
  })

  describe("欄外注の欄の集計", () => {
    it("内容部品の塊の aside", () => {
      const blocks = [{ ...reportDraftText("架空"), aside: "架空の出典" }]

      expect(usageEntryOfBlocks(blocks).blockFields).toEqual(["blockAside"])
    })
  })
})
