import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { MainViewReportRegions } from "../../../../../src/browser/domain/main-view/main-view-shape.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { Report } from "../../../../../src/browser/features/report/report.tsx"
import { regionsOfParts } from "../../../../fixture/report-region.ts"
import { INTERACTIVE, reportParts } from "../../../../fixture/table-report-part.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

function renderRegions(body: MainViewReportRegions) {
  return render(
    <Report
      reveal={false}
      turnId={1}
      className=""
      revealClassName=""
      blockClassName=""
      body={body}
    />,
  )
}

function names(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll("tbody tr")].map(
    (row) => row.firstElementChild?.textContent ?? "",
  )
}

describe("操作できる Table", () => {
  it("全行を見せているときの表は、操作できない Table と同じ DOM", () => {
    const interactive = renderRegions(regionsOfParts(reportParts({ filterable: true }, false)))
    const shown = interactive.container.querySelector(
      "[data-report-region] .table-scroll",
    )?.outerHTML
    cleanup()
    const plain = renderRegions(regionsOfParts(reportParts({}, false)))

    expect(shown).toBeDefined()
    expect(shown).toBe(
      plain.container.querySelector("[data-report-region] .table-scroll")?.outerHTML,
    )
  })

  it("見出しを押すと昇順 → 降順 → 元の順に並ぶ", () => {
    const { container } = renderRegions(regionsOfParts(reportParts(INTERACTIVE)))
    expect(names(container)).toEqual(["ぼ", "あ", "ん"])
    expect(screen.queryByRole("group", { name: "並べ替え" })).toBeNull()
    const heading = () => screen.getByRole("columnheader", { name: /架空の数/ })
    expect(heading().getAttribute("aria-sort")).toBe("none")

    fireEvent.click(within(heading()).getByRole("button"))
    expect(names(container)).toEqual(["あ", "ぼ", "ん"])
    expect(heading().getAttribute("aria-sort")).toBe("ascending")
    expect(heading().textContent).toContain("▲")

    fireEvent.click(within(heading()).getByRole("button"))
    expect(names(container)).toEqual(["ん", "ぼ", "あ"])
    expect(heading().getAttribute("aria-sort")).toBe("descending")
    expect(heading().textContent).toContain("▼")

    fireEvent.click(within(heading()).getByRole("button"))
    expect(names(container)).toEqual(["ぼ", "あ", "ん"])
    expect(heading().getAttribute("aria-sort")).toBe("none")
    expect(heading().textContent).not.toMatch(/[▲▼]/)
  })

  it("絞り込みの群は列の名前を字で持ち、札は枠つきのボタン", () => {
    renderRegions(regionsOfParts(reportParts({ ...INTERACTIVE, filterColumn: 1 }, false)))
    const group = screen.getByRole("group", { name: "絞り込み" })

    expect(within(group).getByText("架空の種別")).toBeTruthy()
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.getAttribute("data-button-variant")),
    ).toEqual(["outline", "outline"])
  })

  it("並べ替えていない見出しも読み上げない印の要素を持ち、見出しの字は増えない", () => {
    renderRegions(regionsOfParts(reportParts(INTERACTIVE)))
    const heading = screen.getByRole("columnheader", { name: /架空の数/ })

    expect(within(heading).getByRole("button").querySelector("[aria-hidden='true']")).not.toBeNull()
    expect(heading.textContent).toBe("架空の数")
  })

  it("6 行の表は sortable を書かなくても見出しのボタンで並べ替えられ、false なら付かない", () => {
    const rows = ["ぼ", "あ", "ん", "う", "え", "お"].map((name, i) => [name, "甲", String(i)])
    const { container } = renderRegions(regionsOfParts(reportParts({ rows }, false)))

    const sortButton = screen.getByRole("button", { name: "架空の名" })
    expect(sortButton.getAttribute("aria-label")).toBe("架空の名")
    fireEvent.click(sortButton)
    expect(names(container)).toEqual(["あ", "う", "え", "お", "ぼ", "ん"])
    cleanup()

    renderRegions(regionsOfParts(reportParts({ rows, sortable: false }, false)))
    expect(screen.queryAllByRole("button")).toEqual([])
  })

  it("並べ替えられない表の見出しには aria-sort もボタンも付けない", () => {
    const { container } = renderRegions(regionsOfParts(reportParts({ filterable: true }, false)))

    expect(container.querySelector("thead th[aria-sort]")).toBeNull()
    expect(container.querySelector("thead button")).toBeNull()
  })

  it("絞り込んでも、数の棒は全行の最大値に照らしたまま", () => {
    const rows = [
      ["ぼ", "甲", "10"],
      ["あ", "乙", "40"],
      ["ん", "甲", "100"],
    ]
    const { container } = renderRegions(regionsOfParts(reportParts({ ...INTERACTIVE, rows })))

    fireEvent.click(screen.getByRole("button", { name: "乙" }))

    expect(names(container)).toEqual(["あ"])
    expect(container.querySelector("tbody span[style*='width']")?.getAttribute("style")).toContain(
      "2em",
    )
  })

  it("どの行にも当たらなければ、見出しの行だけの表と「該当する行はありません」が出る", () => {
    const { container } = renderRegions(regionsOfParts(reportParts(INTERACTIVE)))

    fireEvent.click(screen.getByRole("button", { name: "丙" }))

    expect(container.querySelector("tbody")).toBeNull()
    expect([...container.querySelectorAll("thead th")].map((cell) => cell.textContent)).toEqual([
      "架空の名",
      "架空の種別",
      "架空の数",
    ])
    expect(screen.getByText("該当する行はありません")).toBeTruthy()
  })

  it("結んだ ChoicePicker が無い表は値と件数のバッジを出し、押すと絞り、もう一度押すと全行に戻る", () => {
    const rows = [
      ["ぼ", "甲", "1"],
      ["あ", "乙", "2"],
      ["ん", "甲", "3"],
    ]
    const { container } = renderRegions(
      regionsOfParts(reportParts({ ...INTERACTIVE, rows, filterColumn: 1 }, false)),
    )
    const badges = screen.getByRole("group", { name: "絞り込み" })
    const caption = badges.parentElement
    expect(caption?.textContent).toContain("架空の表")
    expect(container.querySelector("table")?.parentElement?.previousElementSibling).toBe(caption)

    fireEvent.click(screen.getByRole("button", { name: "甲2件" }))
    expect(names(container)).toEqual(["ぼ", "ん"])

    fireEvent.click(screen.getByRole("button", { name: "甲2件" }))
    expect(names(container)).toEqual(["ぼ", "あ", "ん"])
  })

  it("結んだ ChoicePicker がある表・filterColumn が無い表・値が 1 種類の表はバッジを出さない", () => {
    const bound = renderRegions(
      regionsOfParts(reportParts({ ...INTERACTIVE, filterColumn: 1 }, true)),
    )
    expect(screen.queryByRole("group", { name: "絞り込み" })).toBeNull()
    expect(bound.container.querySelector("button")).not.toBeNull()
    cleanup()

    renderRegions(regionsOfParts(reportParts(INTERACTIVE, false)))
    expect(screen.queryByRole("group", { name: "絞り込み" })).toBeNull()
    cleanup()

    const same = ["ぼ", "甲", "1"]
    renderRegions(
      regionsOfParts(reportParts({ ...INTERACTIVE, rows: [same, same], filterColumn: 1 }, false)),
    )
    expect(screen.queryByRole("group", { name: "絞り込み" })).toBeNull()
  })

  it("10 行を超える表で「ほか n 件」を押したあとに並べ替えても、展開は保たれる", () => {
    const many = Array.from({ length: 12 }, (_, index) => [
      `行${String(index + 1)}`,
      "甲",
      String(index + 1),
    ])
    const { container } = renderRegions(regionsOfParts(reportParts({ ...INTERACTIVE, rows: many })))
    expect(names(container)).toHaveLength(11)

    fireEvent.click(screen.getByRole("button", { name: /ほか 2 件/ }))
    fireEvent.click(screen.getByRole("button", { name: "架空の数" }))

    expect(names(container)).toHaveLength(12)
  })

  it("縦に並べる形でも、並べ替えと絞り込みのあとに列の名前と値がずれず、詳細が開閉する", () => {
    const long = (name: string) => `${name}を完成させて、全部のセッションを1つに載せる長い文`
    renderRegions(
      regionsOfParts(
        reportParts({
          ...INTERACTIVE,
          columns: ["架空の名", "架空の種別", "症状", "原因"],
          rows: [
            ["ぼ", "甲", long("症1"), long("因1")],
            ["あ", "乙", long("症2"), long("因2")],
            { cells: ["ん", "甲", long("症3"), long("因3")], detail: "詳細3" },
          ],
        }),
      ),
    )
    const shown = () =>
      screen
        .getAllByRole("cell")
        .filter((cell) => cell.textContent.startsWith("症状"))
        .map((cell) => cell.parentElement?.textContent)
    const row = (name: string, kind: string, index: string) =>
      `${name}架空の種別${kind}症状${long(`症${index}`)}原因${long(`因${index}`)}`

    fireEvent.click(screen.getByRole("button", { name: "架空の名" }))
    expect(shown()).toEqual([row("あ", "乙", "2"), row("ぼ", "甲", "1"), row("ん", "甲", "3")])

    fireEvent.click(screen.getByRole("button", { name: "甲" }))
    expect(shown()).toEqual([row("ぼ", "甲", "1"), row("ん", "甲", "3")])

    expect(screen.queryByText("詳細3")).toBeNull()
    fireEvent.click(screen.getByRole("button", { expanded: false }))
    expect(screen.getByText("詳細3")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { expanded: true }))
    expect(screen.queryByText("詳細3")).toBeNull()
  })
})
