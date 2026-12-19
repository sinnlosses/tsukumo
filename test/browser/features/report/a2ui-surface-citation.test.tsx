import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { regionsOfInput } from "../../../fixture/report-region.ts"

vi.mock("../../../../src/browser/stores/browser-error-report.ts", () => ({
  reportBrowserError: vi.fn<(route: string, error: unknown) => void>(),
}))

const { Report } = await import("../../../../src/browser/features/report/report.tsx")

beforeAll(async () => {
  await loadMarkdown()
})

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const SOURCES = [
  { id: "a", title: "架空の出典A", url: "https://a.example.com/x" },
  { id: "b", title: "架空の出典B", url: "https://www.example.org/y#z" },
]

const paragraph = (id: string, text: string) => ({
  id,
  component: "Paragraph",
  text,
  fold: "",
  aside: "",
})

afterEach(() => {
  cleanup()
})

describe("本文の末尾の出典の一覧", () => {
  it("本文で初めて指された順に番号を振り、番号・題・ホスト名を並べ、行の id はレポートごとに一意", () => {
    const body = regionsOfInput({
      components: [
        {
          id: "root",
          component: "Report",
          conclusion: ["架空の結論。"],
          children: ["s1"],
          sources: SOURCES,
        },
        { id: "s1", component: "Section", heading: "架空の節", children: ["p1", "p2"] },
        paragraph("p1", "架空{{cite: b}}。"),
        paragraph("p2", "架空{{cite: a b}}。"),
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={7} {...NO_CLASS_NAMES} body={body} />,
    )
    const rows = [...container.querySelectorAll('section[aria-label="出典"] li')]

    expect(rows.map((row) => [row.id, row.textContent])).toEqual([
      ["report-source-7-b", "1架空の出典Bwww.example.org"],
      ["report-source-7-a", "2架空の出典Aa.example.com"],
    ])
    const link = rows[0]?.querySelector("a")
    expect(link?.getAttribute("href")).toBe("https://www.example.org/y#z")
    expect(link?.getAttribute("target")).toBe("_blank")
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer")
  })

  it("Claims の出典は、確度の順に並べて描いた順で番号を振る", () => {
    const claim = (text: string, certainty: "confirmed" | "inferred") => ({
      claim: text,
      certainty,
      basis: "",
      howToVerify: "",
      question: "",
      source: "",
    })
    const body = regionsOfInput({
      components: [
        {
          id: "root",
          component: "Report",
          conclusion: ["架空の結論。"],
          children: ["s1"],
          sources: SOURCES,
        },
        { id: "s1", component: "Section", heading: "架空の節", children: ["c1"] },
        {
          id: "c1",
          component: "Claims",
          items: [
            claim("架空の推測{{cite: a}}", "inferred"),
            claim("架空の確定{{cite: b}}", "confirmed"),
          ],
          fold: "",
          aside: "",
        },
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={7} {...NO_CLASS_NAMES} body={body} />,
    )
    const rows = [...container.querySelectorAll('section[aria-label="出典"] li')]

    expect(rows.map((row) => row.id)).toEqual(["report-source-7-b", "report-source-7-a"])
  })

  it("sources の無いレポートでは一覧を出さない", () => {
    const body = regionsOfInput({
      components: [
        { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["p1"] },
        paragraph("p1", "架空の段落。"),
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={7} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(container.querySelector('section[aria-label="出典"]')).toBeNull()
  })
})
