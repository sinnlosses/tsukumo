import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { regionsOfInput } from "../../../fixture/report-region.ts"

vi.mock("../../../../src/browser/stores/browser-error-report.ts", () => ({
  reportBrowserError: vi.fn<(route: string, error: unknown) => void>(),
}))

const { Report } = await import("../../../../src/browser/features/report/report.tsx")

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const paragraph = (id: string, text: string) => ({
  id,
  component: "Paragraph",
  text,
  fold: "",
  aside: "",
})

const TWO_SECTIONS = [
  { id: "s1", component: "Section", heading: "架空の節一", children: ["p1"] },
  { id: "s2", component: "Section", heading: "架空の節二", children: ["p2"] },
  paragraph("p1", "架空語の文。"),
  paragraph("p2", "また架空語の文。"),
]

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const TERM_MARK = "button[aria-describedby]"

describe("用語の注の初出", () => {
  it("2つの節の段落に同じ語があっても、最初の節の段落の1か所だけが注を受け取る", () => {
    const body = regionsOfInput({
      components: [
        {
          id: "root",
          component: "Report",
          conclusion: ["架空の結論。"],
          children: ["s1", "s2"],
          terms: [{ term: "架空語", note: "架空の注。" }],
        },
        ...TWO_SECTIONS,
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={7} {...NO_CLASS_NAMES} body={body} />,
    )
    const marks = [...container.querySelectorAll(TERM_MARK)]

    expect(marks.map((mark) => [mark.textContent, mark.getAttribute("aria-describedby")])).toEqual([
      ["架空語", "report-term-7-1"],
    ])
    expect(marks[0]?.closest("p")?.textContent).toContain("の文。")
    expect(marks[0]?.closest("p")?.textContent).not.toContain("また")
  })

  it("terms の無いレポートでは、どの欄も注を受け取らない", () => {
    const body = regionsOfInput({
      components: [
        {
          id: "root",
          component: "Report",
          conclusion: ["架空の結論。"],
          children: ["s1", "s2"],
        },
        ...TWO_SECTIONS,
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={7} {...NO_CLASS_NAMES} body={body} />,
    )

    expect(container.querySelectorAll(TERM_MARK)).toHaveLength(0)
  })
})
