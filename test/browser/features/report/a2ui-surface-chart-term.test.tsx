import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import { stubFigureControl } from "../../../fixture/markdown-figure-stub.tsx"
import { regionsOfInput } from "../../../fixture/report-region.ts"

vi.mock("../../../../src/browser/features/report/markdown.tsx", async (importOriginal) =>
  (await import("../../../fixture/markdown-figure-stub.tsx")).markdownWithStubFigure(
    importOriginal,
  ),
)

vi.mock("../../../../src/browser/stores/browser-error-report.ts", () => ({
  reportBrowserError: vi.fn<(route: string, error: unknown) => void>(),
}))

const { Report } = await import("../../../../src/browser/features/report/report.tsx")

const NO_CLASS_NAMES = { className: "", revealClassName: "", blockClassName: "" }

const CHART = {
  id: "c1",
  component: "Chart",
  chartKind: "bar",
  title: "架空の図",
  labels: ["架空1月", "架空2月"],
  series: [{ name: "架空系列", values: [3, 1] }],
  horizontal: false,
  emphasis: [],
  fold: "",
  aside: "",
} as const

const BODY = regionsOfInput({
  components: [
    { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1", "s2"] },
    { id: "s1", component: "Section", heading: "架空の一", children: ["c1", "p1"] },
    CHART,
    { id: "p1", component: "Paragraph", text: "架空1月は多い。", fold: "", aside: "" },
    { id: "s2", component: "Section", heading: "架空の二", children: ["p2"] },
    { id: "p2", component: "Paragraph", text: "架空2月は少ない。", fold: "", aside: "" },
  ],
})

beforeAll(async () => {
  await loadMarkdown()
})

beforeEach(() => {
  stubFigureControl.show.mockClear()
  stubFigureControl.hide.mockClear()
})

afterEach(() => {
  cleanup()
})

describe("地の文の語と同じ節の図を結ぶ", () => {
  const renderReport = () =>
    render(<Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={BODY} />)

  it("同じ節の語に重ねると項目の位置で札を出し、離れる・フォーカスが外れる・Esc で消す", () => {
    const { container } = renderReport()
    const mark = container.querySelector<HTMLElement>("[data-chart-term]")
    if (mark === null) {
      throw new Error("結ぶ語の印が無い")
    }

    fireEvent.pointerOver(mark)
    expect(stubFigureControl.show).toHaveBeenLastCalledWith(0)

    fireEvent.pointerOut(mark)
    fireEvent.blur(mark)
    fireEvent.keyDown(mark, { key: "Escape" })
    expect(stubFigureControl.hide).toHaveBeenCalledTimes(3)

    fireEvent.focus(mark)
    expect(stubFigureControl.show).toHaveBeenCalledTimes(2)
  })

  it("行が2つ以上の share は、部分の名前でなく行の名前を結ぶ", () => {
    const share = {
      ...CHART,
      chartKind: "share",
      series: [
        { name: "架空の前", values: [3, 1] },
        { name: "架空の後", values: [1, 3] },
      ],
    } as const
    const body = regionsOfInput({
      components: [
        { id: "root", component: "Report", conclusion: ["架空の結論。"], children: ["s1"] },
        { id: "s1", component: "Section", heading: "架空の一", children: ["c1", "p1"] },
        share,
        {
          id: "p1",
          component: "Paragraph",
          text: "架空の後は架空1月が減った。",
          fold: "",
          aside: "",
        },
      ],
    })
    const { container } = render(
      <Report reveal={false} turnId={1} {...NO_CLASS_NAMES} body={body} />,
    )
    const marks = [...container.querySelectorAll<HTMLElement>("[data-chart-term]")]

    expect(marks.map((mark) => mark.textContent)).toEqual(["架空の後"])
    marks.forEach((mark) => fireEvent.pointerOver(mark))
    expect(stubFigureControl.show).toHaveBeenLastCalledWith(1)
  })

  it("図の無い節の語は結ばれず、札も出ない", () => {
    const { container } = renderReport()
    const sections = container.querySelectorAll('[data-report-region="section"]')

    expect(sections[0]?.querySelectorAll("[data-chart-term]")).toHaveLength(1)
    expect(sections[1]?.querySelectorAll("[data-chart-term]")).toHaveLength(0)
    expect(stubFigureControl.show).not.toHaveBeenCalled()
  })
})
