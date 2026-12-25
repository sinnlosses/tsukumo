import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { TableFigure } from "../../../../../src/browser/features/report/leaf/table-leaf.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { newLeafHtml, PLAIN_LEAF_VALUE } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type TablePart = Extract<A2uiReportComponent, { readonly component: "Table" }>

function pair(rows: TablePart["rows"]) {
  const base = {
    title: "",
    columns: ["機種", "値段", "重さ"],
    rows,
    rest: "",
    legend: [],
    fold: "",
    aside: "",
    emphasisColumn: 1,
  }
  const part: TablePart = { id: "t1", component: "Table", ...base }
  return { block: { kind: "table", ...base } as const, part }
}

/** セルに付いた印の数（凡例の見本は読み上げ名を持たないので数えない）。 */
const marks = (html: string) => html.match(/aria-label="最良"/g)?.length ?? 0

describe("Table の行の best の印", () => {
  it("best の列のセルに印が1つずつ付く", () => {
    const { block, part } = pair([
      { cells: ["架空のA", "10", "3"], best: 1 },
      { cells: ["架空のB", "20", "2"], best: 2 },
      ["架空のC", "30", "1"],
    ])

    expect(marks(newLeafHtml(block, part))).toBe(2)
  })

  it("best の無い表と columns の外の位置を持つ行には印が出ない", () => {
    const none = pair([["架空のA", "10", "3"]])
    const outside = pair([{ cells: ["架空のA", "10", "3"], best: 3 }])

    expect(marks(newLeafHtml(none.block, none.part))).toBe(0)
    expect(marks(newLeafHtml(outside.block, outside.part))).toBe(0)
  })

  it("印のある表だけが凡例で印の意味を言う", () => {
    const marked = pair([{ cells: ["架空のA", "10", "3"], best: 1 }])
    const none = pair([["架空のA", "10", "3"]])

    expect(newLeafHtml(marked.block, marked.part)).toContain("最良</span></span>")
    expect(newLeafHtml(none.block, none.part)).not.toContain("最良")
  })

  it("行の順が入れ替わっても印は同じ行に付いて回る", () => {
    const { part } = pair([
      { cells: ["架空のA", "10", "3"], best: 1 },
      { cells: ["架空のB", "20", "2"], best: 2 },
    ])
    const { container } = render(
      <div data-report-region="section">
        <TableFigure part={part} value={PLAIN_LEAF_VALUE} rowOrder={[1, 0]} />
      </div>,
    )
    const rows = [...container.querySelectorAll("tbody tr")].map((row) => [
      row.querySelectorAll("td")[0]?.textContent,
      row.querySelectorAll("td")[1]?.querySelector('[role="img"]') !== null,
      row.querySelectorAll("td")[2]?.querySelector('[role="img"]') !== null,
    ])

    expect(rows).toEqual([
      ["架空のB", false, true],
      ["架空のA", true, false],
    ])
  })
})
