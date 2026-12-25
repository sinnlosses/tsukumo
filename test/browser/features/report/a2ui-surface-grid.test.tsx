import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { regionsOfParts } from "../../../fixture/report-region.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const GRID_PARTS = [
  { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
  { id: "s1", component: "Section", heading: "架空の格子", children: ["g1"] },
  { id: "g1", component: "Grid", children: ["n1", "n2", "n3", "n4"] },
  ...["n1", "n2", "n3", "n4"].map((id) => ({
    id,
    component: "Paragraph",
    text: `架空の${id}。`,
  })),
]

const TUNED_PARTS = [
  { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
  { id: "s1", component: "Section", heading: "架空の試算", children: ["g1"] },
  { id: "g1", component: "Grid", children: ["c", "k", "n1"] },
  {
    id: "c",
    component: "Chart",
    chartKind: "bar",
    title: "架空の図",
    labels: ["甲", "乙"],
    series: [{ name: "架空の系列", values: [1, 2] }],
  },
  {
    id: "k",
    component: "ParameterSlider",
    name: "n",
    label: "架空の件数",
    min: 1,
    max: 4,
    step: 1,
    initial: 2,
  },
  { id: "n1", component: "Paragraph", text: "架空のn1。" },
]

/** 格子の幅を決めて描き、格子の要素を並びの順に返す。 */
function renderGrids(width: number, parts: readonly unknown[]): readonly HTMLElement[] {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width)
  const { container } = render(
    <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={regionsOfParts(parts)} />,
  )
  return [...container.querySelectorAll<HTMLElement>("[data-part-grid]")]
}

function renderGrid(width: number): HTMLElement {
  const [grid] = renderGrids(width, GRID_PARTS)
  if (grid === undefined) throw new Error("格子が描かれていない")
  return grid
}

const columnsOf = (grid: HTMLElement) => grid.style.getPropertyValue("--report-grid-columns")

describe("Grid の描画", () => {
  it("子ごとにセルを1つ置いて格子の中に並べ、広い器では横に並び、狭い器では1列に折り返す", () => {
    const grid = renderGrid(2000)

    expect([...grid.children].map((cell) => cell.textContent)).toEqual([
      "架空のn1。",
      "架空のn2。",
      "架空のn3。",
      "架空のn4。",
    ])
    expect(columnsOf(grid)).toBe("4")
    cleanup()
    expect(columnsOf(renderGrid(200))).toBe("1")
  })

  it("つまみと図を持つ格子は、子が3つでもつまみを上の格子に分け、図と値を2列に並べる", () => {
    const grids = renderGrids(2000, TUNED_PARTS)

    expect(grids.map((grid) => grid.children.length)).toEqual([1, 2])
    expect(grids[0]?.querySelector("[data-parameter-knob]")).not.toBeNull()
    expect(grids.map(columnsOf)).toEqual(["1", "2"])
  })
})
