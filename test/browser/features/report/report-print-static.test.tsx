import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { Markdown } from "../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { setReportPrinting } from "../../../../src/browser/features/report/report-print-static.ts"
import { Report } from "../../../../src/browser/features/report/report.tsx"
import { regionsOfParts } from "../../../fixture/report-region.ts"

beforeAll(async () => {
  await loadMarkdown()
})

const numbers = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"))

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

function renderAll(): Element {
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

function printing(on: boolean): void {
  act(() => {
    setReportPrinting(on)
  })
}

describe("印刷のあいだだけ全部を描く", () => {
  it("畳んだ行と閉じた詳しい中身を開閉の口なしで描き、終わると元の畳みに戻る", () => {
    const root = renderAll()
    const screenBefore = root.outerHTML

    printing(true)

    for (const number of numbers) {
      expect(root.textContent).toContain(`架空の行${number}`)
      expect(root.textContent).toContain(`架空の項目${number}`)
      expect(root.textContent).toContain(`架空の升${number}`)
    }
    expect(root.textContent).toContain("架空の詳細02")
    expect(root.textContent).toContain("架空の詳細11")
    expect(screen.queryByRole("button", { name: /^ほか / })).toBeNull()
    expect(screen.queryByRole("button", { name: /の詳しい中身$/ })).toBeNull()

    printing(false)

    expect(root.outerHTML).toBe(screenBefore)
  })

  it("画面で開いていた詳しい中身は、印刷のあとも開いたまま", () => {
    const root = renderAll()
    fireEvent.click(screen.getByRole("button", { name: "架空の行02の詳しい中身" }))
    const screenBefore = root.outerHTML

    printing(true)
    printing(false)

    expect(root.outerHTML).toBe(screenBefore)
    expect(root.textContent).toContain("架空の詳細02")
  })
})
