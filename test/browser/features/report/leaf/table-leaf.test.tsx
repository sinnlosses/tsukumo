import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { tableCellTexts } from "../../../../../src/browser/features/report/domain/table-view.ts"
import { TableFigure } from "../../../../../src/browser/features/report/leaf/table-leaf.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import {
  newLeafHtml,
  PLAIN_LEAF_VALUE,
  renderDirectLeaf,
} from "../../../../fixture/direct-leaf-compare.tsx"
import { tableShapeOf } from "../../../../fixture/table-shape.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type TablePart = Extract<A2uiReportComponent, { readonly component: "Table" }>

type TableFields = {
  title?: string
  columns?: TablePart["columns"]
  rest?: string
  fold?: string
  aside?: string
  emphasisColumn?: number
  legend?: TablePart["legend"]
}

function pair(rows: TablePart["rows"], fields: TableFields = {}) {
  const base = {
    title: fields.title ?? "",
    columns: fields.columns ?? ["名前", "件数"],
    rows,
    rest: fields.rest ?? "",
    legend: fields.legend ?? [],
    fold: fields.fold ?? "",
    aside: fields.aside ?? "",
    emphasisColumn: fields.emphasisColumn,
  }
  const part: TablePart = { id: "t1", component: "Table", ...base }
  return { block: { kind: "table", ...base } as const, part }
}

function leafHtml(rows: TablePart["rows"], fields: TableFields = {}): string {
  const { block, part } = pair(rows, fields)
  return newLeafHtml(block, part)
}

const SIMPLE: TablePart["rows"] = [
  ["架空のA", "10"],
  ["架空のB", "5"],
]

const MANY: TablePart["rows"] = Array.from({ length: 12 }, (_, index) => [
  `架空の行${String(index + 1)}`,
  String(index + 1),
])

describe("Table の部品", () => {
  it("数だけの列は右に揃えて棒を置き、数でない字が混じる列は左に揃える", () => {
    const { container } = renderPart(
      pair(
        [
          ["架空のA", "1,200", "約3"],
          ["架空のB", "300", "5"],
        ],
        { columns: ["名前", "件数", "備考"] },
      ).part,
    )
    const [head, ...body] = tableShapeOf(container.innerHTML).tables[0] ?? []

    expect(head?.cells.map((cell) => cell.align)).toEqual(["left", "right", "left"])
    expect(
      body.map((row) => row.cells.map((cell) => cell.marks.includes("report-cell-bar"))),
    ).toEqual([
      [false, true, false],
      [false, true, false],
    ])
  })

  it.each<[string, TablePart["rows"]]>([
    [
      "負の数がある列",
      [
        ["架空のA", "-1"],
        ["架空のB", "5"],
      ],
    ],
    ["行が 1 つの表", [["架空のA", "10"]]],
    [
      "最大値が 0 の列",
      [
        ["架空のA", "0"],
        ["架空のB", "0"],
      ],
    ],
  ])("%s には棒を置かない", (_, rows) => {
    expect(leafHtml(rows)).not.toContain("report-cell-bar")
  })

  it("状態のセルは図柄と文を描き、字の無いセルの状態だけを凡例に並べる", () => {
    const { container } = renderPart(
      pair(
        [
          ["架空のA", { status: "ok", text: "良好" }],
          ["架空のB", { status: "warn", text: "" }],
          ["架空のD", "状態なし"],
        ],
        { columns: ["名前", "状態"] },
      ).part,
    )
    const legend = container.querySelector(".report-table-status-legend")?.textContent ?? ""

    expect(
      [...container.querySelectorAll("tbody tr")].map((row) => row.lastElementChild?.textContent),
    ).toEqual(["良好", "注意", "状態なし"])
    expect([legend.includes("正常"), legend.includes("注意"), legend.includes("異常")]).toEqual([
      false,
      true,
      false,
    ])
  })

  it("全部の状態のセルが字を持つ表は凡例を出さない", () => {
    const { container } = renderPart(
      pair(
        [
          ["架空のA", { status: "ok", text: "進めてよい" }],
          ["架空のB", { status: "warn", text: "来期へ" }],
        ],
        { columns: ["名前", "状態"] },
      ).part,
    )

    expect(container.textContent).not.toContain("注意")
  })

  it("凡例の無い表の札は、字によらず1色で描き、色の凡例を出さない", () => {
    const { container } = renderPart(
      pair(
        ["甲", "乙", "丙", "丁", "戊", "己", "庚"].map((tag) => ["架空", { tag }]),
        { columns: ["名前", "分類"] },
      ).part,
    )
    const legend = container.querySelector(".report-table-status-legend")

    expect(container.innerHTML.match(/report-tag-(\d|none)/g)).toEqual(
      Array.from({ length: 7 }, () => "report-tag-none"),
    )
    expect(legend).toBeNull()
  })

  it("凡例を書いた表は、凡例にある色の札だけを塗り、使った色を見本と語の組で凡例に並べる", () => {
    const { container } = renderPart(
      pair(
        [
          ["架空のA", { tag: "甲", tone: "b" }],
          ["架空のB", { tag: "乙", tone: "d" }],
          ["架空のC", { tag: "丙" }],
        ],
        {
          columns: ["名前", "分類"],
          legend: [
            { tone: "b", label: "架空の分類B" },
            { tone: "c", label: "使わない分類" },
          ],
        },
      ).part,
    )
    const legend = container.querySelector(".report-table-status-legend")

    expect(
      [...container.querySelectorAll("tbody tr")].map(
        (row) => row.lastElementChild?.innerHTML.match(/report-tag-(\d|none)/)?.[0],
      ),
    ).toEqual(["report-tag-2", "report-tag-none", "report-tag-none"])
    expect(legend?.innerHTML.match(/report-tag-(\d|none)/g)).toEqual(["report-tag-2"])
    expect(legend?.textContent).toBe("架空の分類B")
  })

  it("強調の行は1列目にだけ印を置く", () => {
    const { container } = renderPart(
      pair([{ cells: ["架空のA", "10"], emphasis: true }, ["架空のB", "5"]]).part,
    )

    expect(
      [...container.querySelectorAll("tbody tr")].map(
        (row) => row.querySelectorAll("[class*='report-row-emphasis-mark']").length,
      ),
    ).toEqual([1, 0])
  })

  it("rest は表の下に、inline code を code の要素で描いて出す", () => {
    const { container } = renderPart(pair(SIMPLE, { rest: "ほか 3 件は `x.ts` に省略" }).part)
    const rest = container.querySelector(".report-table-rest")

    expect(rest?.textContent).toBe("ほか 3 件は x.ts に省略")
    expect(rest?.querySelector("code")?.textContent).toBe("x.ts")
  })

  it("セルの太字・inline code・リンクを要素で描く", () => {
    const { container } = renderPart(
      pair([
        ["**架空**の `a.ts`", "[リンク](https://example.com)"],
        ["架空のB", "5"],
      ]).part,
    )
    const [name, link] = container.querySelectorAll("tbody tr:first-child td")

    expect(name?.querySelector("strong")?.textContent).toBe("架空")
    expect(name?.querySelector("code")?.textContent).toBe("a.ts")
    expect(link?.querySelector("a")?.getAttribute("href")).toBe("https://example.com")
  })

  it("強調の列は見出しと各データセルに印を1つずつ置き、欄を書かない表には置かない", () => {
    const marks = (html: string) => html.match(/column-emphasis-mark/g)?.length ?? 0

    expect(marks(leafHtml(SIMPLE, { emphasisColumn: 1 }))).toBe(3)
    expect(marks(leafHtml(SIMPLE))).toBe(0)
  })

  it("強調の列の見出しに「採用」の札を1つ出し、欄を書かない表には出さない", () => {
    const badges = (fields: TableFields) =>
      [
        ...renderPart(pair(SIMPLE, fields).part).container.querySelectorAll(
          "[data-tone='emphasis']",
        ),
      ].map((badge) => [badge.closest("th") !== null, badge.textContent])

    expect(badges({ emphasisColumn: 1 })).toEqual([[true, "✓採用"]])
    cleanup()
    expect(badges({})).toEqual([])
  })

  it("列の数以上の強調の列は、印を出さず表を崩さない", () => {
    const html = leafHtml(SIMPLE, { emphasisColumn: 5 })

    expect(html.match(/column-emphasis-mark/g)?.length ?? 0).toBe(0)
    expect(html).toContain("架空のA")
  })

  it("10 行を超える表は 10 行で切り、「ほか n 件」を押すと全行が出る", () => {
    const { container } = renderPart(pair(MANY).part)

    expect(container.querySelectorAll("tbody tr")).toHaveLength(11)
    fireEvent.click(screen.getByRole("button", { name: /ほか 2 件/ }))
    expect(container.querySelectorAll("tbody tr")).toHaveLength(12)
  })

  it("入力のセルの字が全部描画に残る（期待する字が欠けたら落ちる）", () => {
    const rows: TablePart["rows"] = [
      ["架空のA", { status: "ok", text: "良好" }, { from: "3", to: "5" }, { tag: "札" }],
      ["架空のB", "5", "6", "7"],
    ]
    const { part } = pair(rows, { columns: ["名前", "状態", "変化", "札"] })
    const text = textOf(part)
    const expected = rows.flatMap((row) =>
      (Array.isArray(row) ? row : row.cells).flatMap(tableCellTexts),
    )

    expect(expected.filter((word) => !text.includes(word))).toEqual([])
  })

  it("「前から後」のセルは数どうしのときだけ後を太字の印にする", () => {
    const { part } = pair([
      ["架空のA", { from: "3", to: "5" }],
      ["架空のB", { from: "旧", to: "新" }],
    ])
    const { container } = renderPart(part)
    const [numeric, text] = [...container.querySelectorAll("tbody tr")]

    expect(numeric?.querySelector("[class*='report-change-from']")).not.toBeNull()
    expect(numeric?.querySelector("[class*='report-change-to-numeric']")).not.toBeNull()
    expect(text?.querySelector("[class*='report-change-to']")).not.toBeNull()
    expect(text?.querySelector("[class*='report-change-to-numeric']")).toBeNull()
  })

  it("状態の印は role=img と状態の語を持つ", () => {
    const { part } = pair([
      ["架空のA", { status: "warn", text: "注意" }],
      ["架空のB", { status: "ng", text: "不良" }],
    ])
    renderPart(part)

    expect(screen.getByRole("img", { name: "注意" })).toBeTruthy()
    expect(screen.getByRole("img", { name: "異常" })).toBeTruthy()
  })
})

describe("Table の行の詳しい中身", () => {
  const DETAILED: TablePart["rows"] = [
    ["架空のA", "1"],
    { cells: ["架空のB", "2"], detail: "Bの詳しい中身" },
    ["架空のC", "3"],
    { cells: ["架空のD", "4"], emphasis: true, detail: "Dの詳しい中身" },
    ["架空のE", "5"],
  ]
  const toggles = (container: HTMLElement) =>
    [...container.querySelectorAll("button[aria-expanded]")].filter(
      (element) => element instanceof HTMLButtonElement,
    )

  it("detail のある行を持つ表は見出しの1列目にも空きを置き、無い表には置かない", () => {
    const headSpacers = (rows: TablePart["rows"]) =>
      renderPart(pair(rows).part).container.querySelectorAll(
        "thead th:first-child [class*='table-detail-spacer']",
      ).length

    expect(headSpacers(DETAILED)).toBe(1)
    cleanup()
    expect(headSpacers(SIMPLE)).toBe(0)
  })

  it("detail のある行だけに閉じた状態の押しボタンが出て、中身はまだ出ない", () => {
    const { container } = renderPart(pair(DETAILED).part)

    expect(toggles(container).map((button) => button.getAttribute("aria-expanded"))).toEqual([
      "false",
      "false",
    ])
    expect(container.textContent).not.toContain("Bの詳しい中身")
  })

  it("押すと行の直下に全列を通した 1 行で中身が出て、もう一度押すと閉じる", () => {
    const { container } = renderPart(pair(DETAILED).part)
    const [first] = toggles(container)
    if (first === undefined) {
      throw new Error("押しボタンが無い")
    }
    fireEvent.click(first)

    const detailCell = first.closest("tr")?.nextElementSibling?.querySelector("td")
    expect(first.getAttribute("aria-expanded")).toBe("true")
    expect(detailCell?.getAttribute("colspan")).toBe("2")
    expect(detailCell?.textContent).toBe("Bの詳しい中身")
    fireEvent.click(first)
    expect(container.textContent).not.toContain("Bの詳しい中身")
  })

  it("押しボタンの外の、行のほかのセルを押しても開け閉めする", () => {
    const { container } = renderPart(pair(DETAILED).part)
    const [first] = toggles(container)
    const lastCell = first?.closest("tr")?.lastElementChild
    if (first === undefined || !(lastCell instanceof HTMLElement)) {
      throw new Error("押しボタンの行が無い")
    }
    fireEvent.click(lastCell)

    expect(first.getAttribute("aria-expanded")).toBe("true")
    expect(container.textContent).toContain("Bの詳しい中身")
    fireEvent.click(lastCell)
    expect(container.textContent).not.toContain("Bの詳しい中身")
  })

  it("detail を書かない表には押しボタンを出さない", () => {
    expect(toggles(renderPart(pair(SIMPLE).part).container)).toEqual([])
  })

  it("並べ替え・絞り込みで行の順が変わっても、開いた中身は元の行に付いている", () => {
    const { part } = pair(DETAILED)
    const view = (rowOrder: readonly number[]) => (
      <div data-report-region="section">
        <TableFigure part={part} value={PLAIN_LEAF_VALUE} rowOrder={rowOrder} />
      </div>
    )
    const { container, rerender } = render(view([0, 1, 2, 3, 4]))
    const [, second] = toggles(container)
    if (second === undefined) {
      throw new Error("押しボタンが無い")
    }
    fireEvent.click(second)
    expect(container.textContent).toContain("Dの詳しい中身")

    rerender(view([4, 3, 1, 0]))
    const rows = [...container.querySelectorAll("tbody tr")].map((row) => row.textContent)
    expect(rows).toEqual(["架空のE5", "架空のD4", "Dの詳しい中身", "架空のB2", "架空のA1"])
    expect(toggles(container).map((button) => button.getAttribute("aria-expanded"))).toEqual([
      "true",
      "false",
    ])
  })

  it("10 行の畳みは中身の行を数えず、畳まれた行の押しボタンは「ほか n 件」のあとに出る", () => {
    const rows: TablePart["rows"] = Array.from({ length: 12 }, (_, index) =>
      index === 0 || index === 11
        ? { cells: [`架空の行${String(index + 1)}`, "1"], detail: "架空の中身" }
        : [`架空の行${String(index + 1)}`, "1"],
    )
    const { container } = renderPart(pair(rows).part)

    expect(toggles(container)).toHaveLength(1)
    fireEvent.click(toggles(container)[0] ?? container)
    expect(container.querySelectorAll("tbody tr")).toHaveLength(12)
    fireEvent.click(screen.getByRole("button", { name: /ほか 2 件/ }))
    expect(toggles(container)).toHaveLength(2)
    expect(container.querySelectorAll("tbody tr")).toHaveLength(13)
  })
})

describe("Table の濃淡と合計", () => {
  const WEEK: TablePart = {
    id: "week",
    component: "Table",
    title: "",
    columns: ["曜日", "0-6", "6-12", "12-18"],
    rows: [
      ["月", "2", "9", "6"],
      ["火", "1", "12", "8"],
      ["水", "3", "41", "22"],
    ],
    rest: "",
    legend: [],
    fold: "",
    aside: "",
    heat: { from: 1, to: 3 },
    totals: true,
  }
  const levelOf = (cell?: Element) => /report-heat-(\d)/.exec(cell?.innerHTML ?? "")?.[1] ?? "なし"

  it("範囲のセルに段の印を置き、最大のセルにだけ山の印を置き、棒は出さない", () => {
    const { container } = renderPart(WEEK)
    const cells = [...container.querySelectorAll("tbody tr:nth-child(3) td")]

    expect(cells.map(levelOf)).toEqual(["なし", "0", "5", "3", "なし"])
    expect(container.querySelectorAll("[class*='report-heat-peak']")).toHaveLength(1)
    expect(container.querySelector("[class*='report-cell-bar']")).toBeNull()
    expect(container.querySelector("[class*='report-heat-legend']")?.textContent).toBe(
      "少多（最大 41 に枠）",
    )
  })

  it("見出しの右に「計」の列、本体の下に列の合計の行を出す", () => {
    const { container } = renderPart(WEEK)
    const textsOf = (selector: string) =>
      [...container.querySelectorAll(selector)].map((cell) => cell.textContent)

    expect(textsOf("thead th")).toEqual(["曜日", "0-6", "6-12", "12-18", "計"])
    expect(textsOf("tbody td:last-child")).toEqual(["17", "21", "66"])
    expect(textsOf("tfoot td")).toEqual(["計", "6", "62", "36", "104"])
  })

  it("並べ替え・絞り込みのあとも合計の行は最後に残り、見せる行だけを足す", () => {
    const { container } = render(
      <div data-report-region="section">
        <TableFigure part={WEEK} value={PLAIN_LEAF_VALUE} rowOrder={[2, 0]} />
      </div>,
    )
    const rows = [...container.querySelectorAll("tr")].map((row) => row.textContent)

    expect(rows.at(-1)).toBe("計5502883")
    expect(rows.slice(1, -1)).toEqual(["水3412266", "月29617"])
  })

  it("濃淡の範囲が列の外・数でないセルを含んでも、表は崩れずに全行を出す", () => {
    const { container } = renderPart({ ...WEEK, heat: { from: 0, to: 9 }, totals: true })

    expect(container.querySelectorAll("tbody tr")).toHaveLength(3)
    expect(container.textContent).toContain("水")
  })

  it("濃淡も合計も書かない表には印も合計も出さない", () => {
    const { container } = renderPart({ ...WEEK, heat: undefined, totals: undefined })

    expect(container.querySelector("[class*='report-heat']")).toBeNull()
    expect(container.querySelector("tfoot")).toBeNull()
  })
})

describe("Table の字下げ", () => {
  it("段のある行の1列目の td にだけ段の印が付き、2列目以降と段 0 の行には付かない", () => {
    const { container } = renderPart(
      pair([
        ["src/", "57,000"],
        { cells: ["ui/", "31,200"], depth: 1 },
        { cells: ["components/", "18,600"], depth: 2 },
        { cells: ["table.tsx", "2,900"], depth: 3 },
      ]).part,
    )
    const depthsOf = (row: Element) =>
      [...row.querySelectorAll("td")].map(
        (cell) => /report-table-depth-(\d)/.exec(cell.className)?.[1] ?? "なし",
      )

    expect([...container.querySelectorAll("tbody tr")].map(depthsOf)).toEqual([
      ["なし", "なし"],
      ["1", "なし"],
      ["2", "なし"],
      ["3", "なし"],
    ])
  })
})

const renderPart = (part: TablePart) => renderDirectLeaf(part)

function textOf(part: ReturnType<typeof pair>["part"]): string {
  return renderPart(part).container.textContent ?? ""
}
