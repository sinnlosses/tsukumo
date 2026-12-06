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

type SamplesPart = Extract<A2uiReportComponent, { readonly component: "Samples" }>

const VALUES = [1.6, 1.7, 1.7, 1.8, 1.8, 1.8, 1.9, 2.0, 2.2, 2.6]

function drawn(target?: SamplesPart["target"]) {
  const part: SamplesPart = {
    id: "sa",
    component: "Samples",
    title: "架空の起動の 10 回",
    values: VALUES,
    unit: "秒",
    label: "架空の起動時間",
    ...(target === undefined ? {} : { target }),
    fold: "",
    aside: "",
  }
  const { container } = renderDirectLeaf(
    part,
    { kind: "none" },
    { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: 2 } },
  )
  const figure = within(container).getByRole("img")
  return { container, figure }
}

/** 軸の線（横の線）の y。 */
function axisY(figure: HTMLElement): string {
  const axis = [...figure.querySelectorAll("line")].find(
    (line) => line.getAttribute("y1") === line.getAttribute("y2"),
  )
  return axis?.getAttribute("y1") ?? ""
}

/** 軸から上へ伸びる線（中央値と目標の線）。目盛りの短い線は軸より下へ伸びる。 */
function referenceLines(figure: HTMLElement): readonly SVGLineElement[] {
  return [...figure.querySelectorAll("line")].filter(
    (line) => Number(line.getAttribute("y1")) < Number(line.getAttribute("y2")) - 5,
  )
}

describe("SamplesLeaf", () => {
  it("値の数だけ点を、軸より上に描く", () => {
    const { figure } = drawn({ value: 1, label: "目標" })
    const circles = [...figure.querySelectorAll("circle")]

    expect(circles).toHaveLength(VALUES.length)
    for (const circle of circles) {
      expect(Number(circle.getAttribute("cy"))).toBeLessThan(Number(axisY(figure)))
    }
  })

  it("中央値と目標の線を同じ軸まで引き、値と単位を添えたラベルを付ける", () => {
    const { figure } = drawn({ value: 1, label: "目標" })

    expect(within(figure).getByText("中央値 1.8 秒")).toBeDefined()
    expect(within(figure).getByText("目標 1.0 秒")).toBeDefined()
    const lines = referenceLines(figure)
    expect(lines).toHaveLength(2)
    expect(lines.map((line) => line.getAttribute("y2"))).toEqual([axisY(figure), axisY(figure)])
  })

  it("目標を省くと、目標の線とラベルを描かない", () => {
    const { figure } = drawn()

    expect(within(figure).queryByText(/目標/)).toBeNull()
    expect(referenceLines(figure)).toHaveLength(1)
    expect(figure.getAttribute("aria-label")).toBe("架空の起動時間の計測値 10 点・中央値 1.8 秒")
  })

  it("軸の名前に単位を添えて出す", () => {
    const { figure } = drawn()

    expect(within(figure).getByText("架空の起動時間（秒）")).toBeDefined()
  })

  it("題と図の番号が図の下に付く", () => {
    const { container, figure } = drawn()

    const number = within(container).getByText("図2")
    const caption = number.parentElement ?? number
    expect(caption.textContent).toBe("図2架空の起動の 10 回")
    expect(figure.compareDocumentPosition(caption)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
