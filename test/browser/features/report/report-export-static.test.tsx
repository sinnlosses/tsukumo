import { fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { Markdown } from "../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { reportExport } from "../../../../src/browser/features/report/report-export-copy.ts"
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

/** 写しの HTML を、文書に繋がない要素に読み戻す。 */
function parsed(html: string): Element {
  const holder = document.createElement("div")
  holder.innerHTML = html
  const [copy] = holder.children
  if (copy === undefined) throw new Error("写しが空")
  return copy
}

function checkedOf(copy: Element, selector: string): readonly boolean[] {
  return [...copy.querySelectorAll(selector)].map((toggle) => toggle.hasAttribute("checked"))
}

const MORE = "input.report-export-more-toggle"
const DETAIL = "input.report-export-detail-toggle"

describe("書き出しのあいだだけ全部を描く", () => {
  it("畳んだ行と閉じた詳しい中身を写し、開閉は閉じたチェックボックスにして、画面は変えない", () => {
    const root = renderAll()
    const screenBefore = root.outerHTML

    const copy = parsed(reportExport(root).html)

    expect(root.outerHTML).toBe(screenBefore)
    for (const number of numbers) {
      expect(copy.textContent).toContain(`架空の行${number}`)
      expect(copy.textContent).toContain(`架空の項目${number}`)
      expect(copy.textContent).toContain(`架空の升${number}`)
    }
    expect(copy.textContent).toContain("架空の詳細02")
    expect(copy.textContent).toContain("架空の詳細11")
    expect(checkedOf(copy, MORE)).toEqual([false, false, false])
    expect(checkedOf(copy, DETAIL)).toEqual([false, false])
    const moreRows = [...copy.querySelectorAll(".report-export-more")]
    expect(moreRows.map((row) => row.textContent)).toEqual(["ほか 2 件", "ほか 2 件", "ほか 2 件"])
    const detailRows = copy.querySelectorAll("tr.report-export-detail")
    expect(detailRows).toHaveLength(2)
    expect(copy.querySelector('button, [role="button"]')).toBeNull()
    expect(root.textContent).not.toContain("架空の行11")
  })

  it("並べ替えできる表の見出しは、押しボタンを落として字だけを写す", () => {
    const { container } = render(
      <Report
        reveal={false}
        turnId={1}
        className=""
        revealClassName=""
        blockClassName=""
        body={regionsOfParts([
          { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["t1"] },
          {
            id: "t1",
            component: "Table",
            title: "架空の表",
            columns: ["架空の名", "架空の値"],
            sortable: true,
            rows: [
              ["架空の甲", "1"],
              ["架空の乙", "2"],
            ],
          },
        ])}
      />,
    )
    const root = container.firstElementChild
    if (root === null) throw new Error("根が描かれていない")
    expect(root.querySelector("th button")).not.toBeNull()

    const copy = parsed(reportExport(root).html)

    expect(copy.querySelector('button, [role="button"]')).toBeNull()
    expect([...copy.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual([
      "架空の名",
      "架空の値",
    ])
  })

  it("画面で開いた件数と詳しい中身は、開いた状態のチェックボックスになる", () => {
    const root = renderAll()
    for (const more of screen.getAllByRole("button", { name: "ほか 2 件" })) {
      fireEvent.click(more)
    }
    fireEvent.click(screen.getByRole("button", { name: "架空の行11の詳しい中身" }))
    const screenBefore = root.outerHTML

    const copy = parsed(reportExport(root).html)

    expect(root.outerHTML).toBe(screenBefore)
    expect(checkedOf(copy, MORE)).toEqual([true, true, true])
    expect(checkedOf(copy, DETAIL)).toEqual([false, true])
    expect(root.textContent).toContain("架空の詳細11")
  })
})
