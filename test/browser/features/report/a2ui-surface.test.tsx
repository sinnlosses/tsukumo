import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import type { MainViewReportRegions } from "../../../../src/browser/domain/main-view/main-view-shape.ts"
import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../src/shared/report/a2ui-report-catalog.ts"
import { dropPhraseBreaks } from "../../../fixture/direct-leaf-compare.tsx"
import { regionsOfInput, regionsOfParts } from "../../../fixture/report-region.ts"

const reportBrowserError = vi.hoisted(() => vi.fn<(route: string, error: unknown) => void>())
vi.mock("../../../../src/browser/stores/browser-error-report.ts", () => ({
  reportBrowserError,
}))

const { Report } = await import("../../../../src/browser/features/report/report.tsx")

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const LONG = "架空の長い段落。".repeat(30)

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const PARTS = [
  {
    id: "root",
    component: "Report",
    conclusion: ["架空の結論。"],
    children: ["s1", "s2", "p0"],
  },
  { id: "s1", component: "Section", heading: "架空の表", children: ["t1", "m1", "p1"] },
  { id: "t1", component: "Markdown", markdown: "架空の段落。", aside: "架空の出典" },
  { id: "m1", component: "Note", tone: "memo", text: "架空の覚え書き。" },
  { id: "p1", component: "Markdown", markdown: LONG },
  { id: "s2", component: "Section", heading: "架空の二", children: ["p2"] },
  { id: "p2", component: "Markdown", markdown: "架空の二の段落。" },
  { id: "p0", component: "Markdown", markdown: "架空の根の段落。" },
]

const ROW_PARTS = [
  { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
  { id: "s1", component: "Section", heading: "架空の並び", children: ["p1", "r1", "p4"] },
  { id: "p1", component: "Markdown", markdown: "架空の前。" },
  { id: "r1", component: "Row", children: ["c1", "p3"] },
  { id: "c1", component: "Card", child: "p2" },
  { id: "p2", component: "Markdown", markdown: "架空の左。" },
  { id: "p3", component: "Markdown", markdown: "架空の右。" },
  { id: "p4", component: "Markdown", markdown: "架空の後ろ。" },
]

const INTERACTIVE_PARTS = [
  { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
  { id: "s1", component: "Section", heading: "架空の操作", children: ["pick", "t1"] },
  {
    id: "pick",
    component: "ChoicePicker",
    label: "架空の種別",
    options: [
      { label: "甲", value: "甲" },
      { label: "乙", value: "乙" },
    ],
    value: { path: "/view/t1/filter" },
  },
  {
    id: "t1",
    component: "Table",
    title: "架空の表",
    columns: ["架空の名", "架空の種別", "架空の数"],
    rows: [
      ["ぼ", "甲", "10"],
      ["あ", "乙", "9"],
      ["ん", "甲", "100"],
    ],
    sortable: true,
    filterable: true,
  },
]

/** 表の本文の行の先頭のセルを、描かれた順に返す。 */
function bodyRowNames(container: HTMLElement): readonly string[] {
  return [...container.querySelectorAll("tbody tr")].map(
    (row) => row.firstElementChild?.textContent ?? "",
  )
}

describe("操作できる Table と ChoicePicker", () => {
  it("見出しを押すと並びが変わり、押し直すと降順、もう一度で元に戻る", () => {
    const body = regionsOfInput({ components: INTERACTIVE_PARTS })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )
    expect(bodyRowNames(container)).toEqual(["ぼ", "あ", "ん"])

    fireEvent.click(screen.getByRole("button", { name: "架空の数" }))
    expect(bodyRowNames(container)).toEqual(["あ", "ぼ", "ん"])

    fireEvent.click(screen.getByRole("button", { name: /架空の数/ }))
    expect(bodyRowNames(container)).toEqual(["ん", "ぼ", "あ"])

    fireEvent.click(screen.getByRole("button", { name: /架空の数/ }))
    expect(bodyRowNames(container)).toEqual(["ぼ", "あ", "ん"])
  })

  it("ChoicePicker の選択で行が絞られ、選び直すと戻る", () => {
    const body = regionsOfParts(INTERACTIVE_PARTS)
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    fireEvent.click(screen.getByRole("button", { name: "乙" }))
    expect(bodyRowNames(container)).toEqual(["あ"])

    fireEvent.click(screen.getByRole("button", { name: "甲" }))
    expect(bodyRowNames(container)).toEqual(["ぼ", "ん"])

    fireEvent.click(screen.getByRole("button", { name: "甲" }))
    expect(bodyRowNames(container)).toEqual(["ぼ", "あ", "ん"])
  })

  it("どの行にも当たらない選びでは、見出しの行だけの表と「該当する行はありません」が出る", () => {
    const parts = INTERACTIVE_PARTS.map((part) =>
      part.id === "pick"
        ? { ...part, options: [...(part.options ?? []), { label: "丙", value: "丙" }] }
        : part,
    )
    const body = regionsOfParts(parts)
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    fireEvent.click(screen.getByRole("button", { name: "丙" }))

    expect(bodyRowNames(container)).toEqual([])
    expect([...container.querySelectorAll("thead th")].map((cell) => cell.textContent)).toEqual([
      "架空の名",
      "架空の種別",
      "架空の数",
    ])
    expect(screen.getByText("該当する行はありません")).toBeTruthy()
  })

  it("sortable・filterable を使わない Table は部品が直接描き、ボタンを出さない", () => {
    const plainParts = INTERACTIVE_PARTS.filter((part) => part.id !== "pick").map((part) =>
      part.id === "t1" ? { ...part, sortable: undefined, filterable: undefined } : part,
    )
    const body = regionsOfInput({
      components: plainParts.map((part) =>
        part.id === "s1" ? { ...part, children: ["t1"] } : part,
      ),
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(screen.queryAllByRole("button")).toEqual([])
    expect(
      [...container.querySelectorAll("[data-report-region] table tbody tr")].map(
        (row) => row.firstElementChild?.textContent,
      ),
    ).toEqual(["ぼ", "あ", "ん"])
  })
})

describe("Divider", () => {
  const dividerParts = (axis: object) => [
    { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
    { id: "s1", component: "Section", heading: "架空の区切り", children: ["p1", "d1", "p2"] },
    { id: "p1", component: "Markdown", markdown: "架空の前。" },
    { id: "d1", component: "Divider", ...axis },
    { id: "p2", component: "Markdown", markdown: "架空の後ろ。" },
  ]

  it("Section の中の 2 つの部品の間に罫が 1 つ引かれる", () => {
    const body = regionsOfParts(dividerParts({}))
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    const rules = [...container.querySelectorAll('[data-report-region] [role="separator"]')]
    expect(rules).toHaveLength(1)
    expect(rules[0]?.previousElementSibling?.textContent).toBe("架空の前。")
    expect(rules[0]?.nextElementSibling?.textContent).toBe("架空の後ろ。")
    expect(rules[0]?.getAttribute("aria-orientation")).toBe("horizontal")
  })

  it("axis が vertical なら縦の罫になる", () => {
    const body = regionsOfParts(dividerParts({ axis: "vertical" }))
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(container.querySelector('[role="separator"]')?.getAttribute("aria-orientation")).toBe(
      "vertical",
    )
  })
})

describe("Quote", () => {
  it("Section の中の Quote は欄の Markdown を通らず、文と出典を直接描く", () => {
    const body = regionsOfInput({
      components: [
        { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
        { id: "s1", component: "Section", heading: "架空の引用", children: ["p1", "q1"] },
        { id: "p1", component: "Markdown", markdown: "架空の前。" },
        { id: "q1", component: "Quote", text: "架空の引用の一文", source: "架空の出典" },
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    dropPhraseBreaks(container)
    const quote = container.querySelector('[data-report-region="section"] blockquote')
    expect(quote?.firstChild?.textContent).toBe("架空の引用の一文")
    expect(quote?.querySelector("cite")?.textContent).toBe("— 架空の出典")
    expect(occurrencesIn(container, "架空の引用の一文")).toBe(1)
  })
})

describe("DescriptionList", () => {
  it("Section の中の DescriptionList は欄の Markdown を通らず、dl で直接描く", () => {
    const body = regionsOfInput({
      components: [
        { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
        { id: "s1", component: "Section", heading: "架空の前提", children: ["d1"] },
        {
          id: "d1",
          component: "DescriptionList",
          items: [{ term: "架空の上限", description: "60" }],
        },
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(container.querySelector('[data-report-region="section"] dl dt')?.textContent).toBe(
      "架空の上限",
    )
    expect(container.querySelector('[data-report-region="section"] dl dd')?.textContent).toBe("60")
    expect(occurrencesIn(container, "架空の上限")).toBe(1)
  })
})

describe("頭とお願い（A2UI の面）", () => {
  it("結論・数のカード・お願いは欄の Markdown を通らず、値から直接描く", () => {
    const keyFigures = [
      { before: "", value: "14", total: "", label: "架空の区画", series: [], better: "" },
      { before: "", value: "9", total: "", label: "架空の未了", series: [], better: "" },
      { before: "", value: "21", total: "", label: "架空の済み", series: [], better: "" },
    ]
    const body = regionsOfInput({
      components: PARTS.map((part) =>
        part.id === "root" ? { ...part, keyFigures, favor: "架空のお願い。" } : part,
      ),
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    const head = container.querySelector('[data-report-region="head"]')
    expect(head?.querySelector(":scope > div > p")?.textContent).toBe("架空の結論。")
    expect(head?.querySelectorAll("b")[0]?.textContent).toBe("14")
    const favor = container.querySelector('[data-report-region="favor"]')
    expect(favor?.id).toBe(body.a2ui.favor.id)
    expect(favor?.textContent).toContain("お願い")
    expect(favor?.textContent).toContain("架空のお願い。")
    expect([
      occurrencesIn(container, "架空の結論。"),
      occurrencesIn(container, "架空の区画"),
    ]).toEqual([1, 1])
  })
})

describe("部品の一覧のある本文（A2UI の面）", () => {
  it("配置の部品の無い一覧は、面の入れ物を 1 枚だけ挟んで内容部品を描く", () => {
    const body = regionsOfInput({ components: PARTS })
    expect(body.a2ui.kind).toBe("surface")

    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )
    const hosts = container.querySelectorAll("a2ui-react-report").length
    const otherHosts = [...container.querySelectorAll("[data-report-body] *")].filter((element) =>
      element.localName.startsWith("a2ui-"),
    ).length

    dropPhraseBreaks(container)
    expect(container.querySelector("[data-report-body]")?.innerHTML).toContain("架空の覚え書き。")
    expect([hosts, otherHosts]).toEqual([1, 0])
  })

  it("演出は面の中の本文の根に掛かる（根を描いた時点で本文が揃っている）", () => {
    const body = regionsOfInput({ components: PARTS })
    const { container } = render(
      <Report reveal={true} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(container.querySelector("[data-report-body]")?.hasAttribute("data-revealing")).toBe(true)
  })

  it("Row は節の欄の中に子の数だけ区画を並べ、Card は枠で包み、前後の内容部品は欄の塊のまま", () => {
    const body = regionsOfParts(ROW_PARTS)
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    const region = container.querySelector('[data-report-section="0"]')
    const row = region?.querySelector(':scope > [class*="report-block-row"]')
    const cells = row?.querySelectorAll(':scope > [class*="report-block-row-cell"]')
    expect(cells?.length).toBe(2)
    expect(cells?.[0]?.querySelector('[class*="report-block-panel"]')?.textContent).toBe(
      "架空の左。",
    )
    expect(cells?.[1]?.textContent).toBe("架空の右。")
    expect(
      [...(region?.children ?? [])].map((child) =>
        child === row ? "row" : (child.textContent ?? ""),
      ),
    ).toEqual(["架空の並び", "架空の前。", "row", "架空の後ろ。"])
    expect(region?.firstElementChild?.tagName).toBe("H3")
  })

  it("記法の字を含む見出しは、見出しの要素を React で描かず欄の Markdown に任せる", () => {
    const body = regionsOfInput({
      components: ROW_PARTS.map((part) =>
        part.component === "Section" ? { ...part, heading: "架空の `code` 見出し" } : part,
      ),
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )

    const heading = container.querySelector('[data-report-section="0"]')?.firstElementChild
    expect(heading?.textContent).toBe("架空の code 見出し")
    expect(heading?.querySelector("code")?.textContent).toBe("code")
  })

  it("面が作れなかった本文は、節を落として「本文を描けませんでした」を出し、頭とお願いは描いて、原因を診断ログへ送る", () => {
    const body = regionsOfInput({ components: withFavor(PARTS) })
    if (body.a2ui.kind !== "surface") throw new Error("面にならなかった")
    const broken: MainViewReportRegions = {
      ...body,
      a2ui: {
        ...body.a2ui,
        components: [...body.a2ui.components, rejectedPart()],
      },
    }

    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={broken} />,
    )

    expect(container.textContent).toContain("本文を描けませんでした")
    expect(container.textContent).not.toContain("架空の覚え書き。")
    expect(container.querySelector('[data-report-region="head"]')).not.toBeNull()
    expect(container.querySelector('[data-report-region="favor"]')?.textContent).toContain(
      "架空のお願い。",
    )
    expect(reportBrowserError).toHaveBeenCalledWith("render-failure", expect.anything())
  })

  it("根の Report が無い一覧は、頭とお願いだけを値から描く", () => {
    const body = regionsOfInput({ components: withFavor(PARTS) })
    if (body.a2ui.kind !== "surface") throw new Error("面にならなかった")
    const noRoot: MainViewReportRegions = {
      ...body,
      a2ui: { kind: "none", head: body.a2ui.head, favor: body.a2ui.favor },
    }

    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={noRoot} />,
    )

    expect(container.querySelector('[data-report-region="head"]')?.textContent).toContain(
      "架空の結論。",
    )
    expect(container.querySelector('[data-report-region="favor"]')?.textContent).toContain(
      "架空のお願い。",
    )
    expect(container.querySelector("[data-report-section]")).toBeNull()
  })
})

function occurrencesIn(container: HTMLElement, text: string): number {
  return container.textContent.split(text).length - 1
}

function withFavor(parts: typeof PARTS) {
  return parts.map((part) => (part.id === "root" ? { ...part, favor: "架空のお願い。" } : part))
}

/** A2UI の検証が拒む部品（`Markdown` の `markdown` が文字列でない）。型の外の値なので JSON から読む。 */
function rejectedPart(): A2uiReportComponent {
  return JSON.parse('{"id":"bad","component":"Markdown","markdown":5}')
}
