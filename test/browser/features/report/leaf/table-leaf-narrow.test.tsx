import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type TablePart = Extract<A2uiReportComponent, { readonly component: "Table" }>

function renderTable(fields: Pick<TablePart, "columns" | "rows"> & Partial<TablePart>): Element {
  const { container } = renderDirectLeaf({
    id: "t1",
    component: "Table",
    title: "",
    rest: "",
    legend: [],
    fold: "",
    aside: "",
    ...fields,
  })
  const scroll = container.querySelector(".table-scroll")
  if (scroll === null) {
    throw new Error("表の器が無い")
  }
  return scroll
}

const slimHeads = (scroll: Element) =>
  Array.from(scroll.querySelectorAll("th"), (cell) => cell.matches(".report-table-slim"))

const LONG = "架空の常駐の1サーバを完成させて、全部のセッションを1つに載せる"

const cellTexts = (scroll: Element) =>
  Array.from(scroll.querySelectorAll("tbody tr"), (row) =>
    Array.from(row.children, (cell) => cell.textContent),
  )

describe("縦に並べる形", () => {
  it("1列目のほかの全部のセルが、空のセルも、列の名前と値の組になる", () => {
    const scroll = renderTable({
      columns: ["項目", "症状", "原因", "担当"],
      rows: [
        ["架空のA", LONG, LONG, "甲"],
        ["架空のB", LONG, LONG, ""],
      ],
    })

    expect(cellTexts(scroll)).toEqual([
      ["架空のA", `症状${LONG}`, `原因${LONG}`, "担当甲"],
      ["架空のB", `症状${LONG}`, `原因${LONG}`, "担当"],
    ])
  })

  it("採った列は名前の横に、採った列が1列目なら見出しの値の横に「✓ 採用」が付く", () => {
    const table = { columns: ["項目", "症状", "原因"], rows: [["架空のA", LONG, LONG]] }

    expect(cellTexts(renderTable({ ...table, emphasisColumn: 1 }))).toEqual([
      ["架空のA", `症状✓採用${LONG}`, `原因${LONG}`],
    ])
    cleanup()
    expect(cellTexts(renderTable({ ...table, emphasisColumn: 0 }))).toEqual([
      ["架空のA✓採用", `症状${LONG}`, `原因${LONG}`],
    ])
  })

  it("見た目の並びが変わっても表と読まれるよう role を明示し、「ほか n 件」の行にも付ける", () => {
    const scroll = renderTable({
      columns: ["項目", "症状", "原因"],
      rows: Array.from({ length: 11 }, (_, index) => [String(index), LONG, LONG]),
    })
    const roles = (selector: string) => [
      ...new Set(Array.from(scroll.querySelectorAll(selector), (el) => el.getAttribute("role"))),
    ]

    expect(roles("table")).toEqual(["table"])
    expect(roles("thead, tbody")).toEqual(["rowgroup"])
    expect(roles("tr")).toEqual(["row"])
    expect(roles("th")).toEqual(["columnheader"])
    expect(roles("td")).toEqual(["cell"])
  })

  it.each([
    ["詰める形", ["名前", "甲", "乙", "丙"], ["架空のA", "1", "2", "3"]],
    ["そのままの形", ["名前", "甲", "乙"], ["架空のA", LONG, "2"]],
  ])("%sの表のセルには、列の名前も role も付けない", (_, columns, row) => {
    const scroll = renderTable({ columns, rows: [row] })

    expect(cellTexts(scroll)).toEqual([row])
    expect(scroll.querySelectorAll("[role]")).toHaveLength(0)
  })
})

describe("余白を詰める形", () => {
  it("6列の数の表は、詰める形になり、数の列の最小の幅を外す", () => {
    const scroll = renderTable({
      columns: ["名前", "甲", "乙", "丙", "丁", "戊"],
      rows: [
        ["架空の長めの名前その1", "1", "2", "3", "4", "5"],
        ["架空のB", "6", "7", "8", "9", "10"],
      ],
    })

    expect(scroll.matches(".report-table-tight")).toBe(true)
    expect(slimHeads(scroll)).toEqual([false, true, true, true, true, true])
  })

  it("濃淡の表は、合計の列も最小の幅を外す", () => {
    const scroll = renderTable({
      columns: ["架空の曜日", "朝", "夜"],
      rows: [["架空の長めの名前その1", "1", "2"]],
      heat: { from: 1, to: 2 },
      totals: true,
    })

    expect(scroll.matches(".report-table-tight")).toBe(true)
    expect(slimHeads(scroll)).toEqual([false, true, true, true])
  })

  it("3列の表は詰めない", () => {
    const scroll = renderTable({
      columns: ["名前", "甲", "乙"],
      rows: [["架空のA", "1", "2"]],
    })

    expect(scroll.matches(".report-table-pinned:not(.report-table-tight)")).toBe(true)
    expect(slimHeads(scroll)).toEqual([false, false, false])
  })
})
