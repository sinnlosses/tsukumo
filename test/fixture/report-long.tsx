// 畳まれる長さの表と列挙を持つ架空のレポートと、markdown の表を1つの根に描く。

import { render } from "@testing-library/react"

import { Markdown } from "../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { Report } from "../../src/browser/features/report/report.tsx"
import { regionsOfParts } from "./report-region.ts"

export const numbers = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"))

const PARTS = [
  { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["t1", "l1"] },
  {
    id: "t1",
    component: "Table",
    title: "架空の表",
    columns: ["架空の名", "架空の値"],
    rows: numbers.map((number) =>
      number === "02" || number === "11"
        ? { cells: [`架空の行${number}`, number], detail: `架空の詳細${number}` }
        : [`架空の行${number}`, number],
    ),
  },
  {
    id: "l1",
    component: "ItemList",
    style: "ordered",
    items: numbers.map((number) => ({ text: `架空の項目${number}` })),
  },
]

const MARKDOWN_TABLE = [
  "| 架空の列 |",
  "| --- |",
  ...numbers.map((number) => `| 架空の升${number} |`),
].join("\n")

export function renderAll(): Element {
  const { container } = render(
    <div>
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        body={regionsOfParts(PARTS)}
      />
      <Markdown text={MARKDOWN_TABLE} />
    </div>,
  )
  const root = container.firstElementChild
  if (root === null) throw new Error("根が描かれていない")
  return root
}
