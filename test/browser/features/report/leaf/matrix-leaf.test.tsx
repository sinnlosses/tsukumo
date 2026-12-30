import { cleanup, fireEvent, screen } from "@testing-library/react"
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

type MatrixPart = Extract<A2uiReportComponent, { readonly component: "Matrix" }>

function partOf(rows: MatrixPart["rows"]): MatrixPart {
  return {
    id: "m1",
    component: "Matrix",
    title: "",
    columns: ["甲", "乙"],
    rows,
    fold: "",
    aside: "",
  }
}

const ALL_STATUSES: MatrixPart["rows"] = [
  { name: "架空のA", cells: ["ok", "warn"] },
  { name: "架空のB", cells: ["ng", "na"] },
]

const MANY: MatrixPart["rows"] = Array.from({ length: 12 }, (_, index) => ({
  name: `架空の行${String(index + 1)}`,
  cells: ["ok", "ng"],
}))

const renderPart = (part: MatrixPart) => renderDirectLeaf(part)

describe("Matrix の部品", () => {
  it("交点の印は role=img と状態の語を持ち、数は行 × 列と一致する", () => {
    renderPart(partOf(ALL_STATUSES))

    expect(screen.getAllByRole("img").map((mark) => mark.getAttribute("aria-label"))).toEqual([
      "正常",
      "注意",
      "異常",
      "該当なし",
    ])
  })

  it("行の名前の列を固定する器に入り、余白は詰めない", () => {
    const { container } = renderPart(partOf(ALL_STATUSES))
    const scroll = container.querySelector(".table-scroll")

    expect(scroll?.matches(".report-table-pinned:not(.report-table-tight)")).toBe(true)
  })

  it("入力の行名・列名が全部描画に残り、凡例の印は読み上げから隠す", () => {
    const { container } = renderPart(partOf(ALL_STATUSES))
    const text = container.textContent ?? ""

    expect(["甲", "乙", "架空のA", "架空のB"].filter((word) => !text.includes(word))).toEqual([])
    expect(
      container.querySelectorAll("[class*='matrix-legend-item'] > [aria-hidden='true']"),
    ).toHaveLength(4)
  })

  it("補足のセルは印の下に補足の字を出し、読み上げの語に補足を括弧で添える", () => {
    const { container } = renderPart(
      partOf([{ name: "架空のA", cells: ["ok", { status: "warn", note: "7日まで" }] }]),
    )

    expect(screen.getByRole("img", { name: "注意（7日まで）" })).toBeTruthy()
    expect(container.querySelector("[class*='matrix-note']")?.textContent).toBe("7日まで")
  })

  it("採った列は見出しに「採用」の札を付け、見出し・セル・末尾の行のその列に印を置く", () => {
    const { container } = renderPart({
      ...partOf(ALL_STATUSES),
      emphasisColumn: 1,
      footer: [{ name: "月額", cells: ["100円", "200円"] }],
    })
    const markedTexts = Array.from(
      container.querySelectorAll("th, td"),
      (cell) => cell.querySelector("[class*='column-emphasis-mark']") !== null,
    )

    expect(container.querySelector("thead [data-tone='emphasis']")?.textContent).toBe("✓採用")
    expect(markedTexts.filter(Boolean)).toHaveLength(4)
    expect(Array.from(container.querySelectorAll("tfoot td"), (cell) => cell.textContent)).toEqual([
      "月額",
      "100円",
      "200円",
    ])
  })

  it("列の数以上の採った列は、札も印も出さない", () => {
    const { container } = renderPart({ ...partOf(ALL_STATUSES), emphasisColumn: 5 })

    expect(container.querySelector("[class*='column-emphasis-mark']")).toBeNull()
    expect(container.querySelector("thead [data-tone='emphasis']")).toBeNull()
  })

  it("補足・採った列・末尾の行の無い格子は、札・補足・tfoot を出さない", () => {
    const { container } = renderPart(partOf(ALL_STATUSES))

    expect(
      container.querySelectorAll(
        "[data-tone='emphasis'], [class*='matrix-note'], [class*='column-emphasis-mark'], tfoot",
      ),
    ).toHaveLength(0)
  })

  it("11 行以上の格子は 10 行で切り、「ほか n 件」を押すと全行が出る", () => {
    const { container } = renderPart(partOf(MANY))

    expect(container.querySelectorAll("tbody tr")).toHaveLength(11)
    fireEvent.click(screen.getByRole("button", { name: /ほか 2 件/ }))
    expect(container.querySelectorAll("tbody tr")).toHaveLength(12)
  })
})
