import { cleanup, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type DecisionsPart = Extract<A2uiReportComponent, { readonly component: "Decisions" }>
type DecisionItem = DecisionsPart["items"][number]

const ITEMS = [
  {
    topic: "架空の論点1",
    adopted: { mark: "1b", name: "架空の決定1" },
    reason: "架空の理由1",
    by: "user",
    rejected: [
      { mark: "1a", name: "架空の案A", reason: "架空の退けた理由A" },
      { mark: "", name: "架空の案C", reason: "架空の退けた理由C" },
    ],
  },
  {
    topic: "架空の論点2",
    adopted: { mark: "", name: "架空の決定2" },
    reason: "架空の理由2",
    by: "delegated",
    rejected: [],
  },
  {
    topic: "架空の論点3",
    adopted: { mark: "", name: "架空の決定3" },
    reason: "架空の理由3",
    by: "writer",
    rejected: [{ mark: "", name: "架空の案B", reason: "架空の退けた理由B" }],
  },
] as const satisfies readonly DecisionItem[]

function drawn(captionOrdinal?: number, items: readonly DecisionItem[] = ITEMS) {
  const part: DecisionsPart = {
    id: "dc",
    component: "Decisions",
    title: "架空の3つの論点",
    items: items.map((item) => ({ ...item, rejected: [...item.rejected] })),
    fold: "",
    aside: "",
  }
  const { container } = renderDirectLeaf(
    part,
    undefined,
    captionOrdinal === undefined
      ? PLAIN_LEAF_VALUE
      : { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "table", ordinal: captionOrdinal } },
  )
  const table = within(container).getByRole("table")
  const rows = within(table)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("cell").length > 0)
  return { container, table, rows, cells: rows.map((row) => within(row).getAllByRole("cell")) }
}

const textsOf = (elements: readonly Element[]) => elements.map((element) => element.textContent)

describe("Decisions の部品", () => {
  it("4つの列の見出しを持つ表で、論点ごとの行が書いた順に論点・採った案・理由・決定の4セルを持つ", () => {
    const { container, table, cells } = drawn()

    expect(within(container).getAllByRole("table")).toHaveLength(1)
    expect(textsOf(within(table).getAllByRole("columnheader"))).toEqual([
      "論点",
      "採った案",
      "理由・退けた案",
      "決定",
    ])
    expect(cells.map((row) => row.length)).toEqual([4, 4, 4])
    expect(cells.map((row) => row[0]?.textContent)).toEqual([
      "架空の論点1",
      "架空の論点2",
      "架空の論点3",
    ])
    expect(cells.map((row) => row[2]?.querySelector("p")?.textContent)).toEqual([
      "架空の理由1",
      "架空の理由2",
      "架空の理由3",
    ])
  })

  it("採った案は記号があれば記号と名前、記号が無ければ名前だけを出す", () => {
    const { cells } = drawn()

    expect(cells.map((row) => row[1]?.textContent)).toEqual([
      "1b 架空の決定1",
      "架空の決定2",
      "架空の決定3",
    ])
  })

  it("決定者の印は短い語で、利用者だけが強調の色、委任と書き手は灰", () => {
    const { cells } = drawn()

    expect(
      cells.map((row) => {
        const badge = row[3]?.querySelector<HTMLElement>("[data-tone]")
        return [badge?.textContent, badge?.dataset["tone"]]
      }),
    ).toEqual([
      ["利用者", "accent"],
      ["委任", "neutral"],
      ["書き手", "neutral"],
    ])
  })

  it("退けた案は「退けた案」の名前の一覧に1案1行で並び、打ち消し線は記号があれば記号に、無ければ名前に引く", () => {
    const { cells } = drawn()

    const lists = cells.map((row) =>
      row[2] === undefined ? null : within(row[2]).queryByRole("list", { name: "退けた案" }),
    )
    expect(lists[1]).toBeNull()
    expect(
      [lists[0], lists[2]].map((list) =>
        within(list ?? document.body)
          .getAllByRole("listitem")
          .map((item) => [item.textContent, textsOf([...item.querySelectorAll("s")])]),
      ),
    ).toEqual([
      [
        ["1a架空の案A — 架空の退けた理由A", ["1a"]],
        ["架空の案C — 架空の退けた理由C", ["架空の案C"]],
      ],
      [["架空の案B — 架空の退けた理由B", ["架空の案B"]]],
    ])
  })

  it("理由を省いた行のうち、決定者が利用者でなく退けた案がある行だけに、理由の列の頭へ「理由の記録なし」が出る", () => {
    const { cells } = drawn(
      undefined,
      ITEMS.map((item) => ({ ...item, reason: "" })),
    )

    const unrecorded = cells.map((row) =>
      row[2] === undefined ? null : within(row[2]).queryByText("理由の記録なし"),
    )
    expect(unrecorded.map((label) => label !== null)).toEqual([false, false, true])
    expect(cells[2]?.[2]?.firstElementChild).toBe(unrecorded[2])
  })

  it("題と表の番号が表の上に付く", () => {
    const { container, table } = drawn(3)

    const number = within(container).getByText("表3")
    const caption = number.parentElement ?? number
    expect(caption.textContent).toBe("表3 架空の3つの論点")
    expect(caption.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })
})
