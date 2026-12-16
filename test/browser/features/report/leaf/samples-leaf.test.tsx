import { cleanup, within } from "@testing-library/react"
import { sortBy } from "remeda"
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

const GOAL = { value: 1, label: "目標" }

function drawn(fields: Partial<Pick<SamplesPart, "values" | "axis" | "target" | "better">> = {}) {
  const part: SamplesPart = {
    id: "sa",
    component: "Samples",
    title: "架空の起動の 10 回",
    values: VALUES,
    unit: "秒",
    label: "架空の起動時間",
    axis: "value",
    target: [],
    better: "",
    fold: "",
    aside: "",
    ...fields,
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
    const { figure } = drawn({ target: [GOAL] })
    const circles = [...figure.querySelectorAll("circle")]

    expect(circles).toHaveLength(VALUES.length)
    for (const circle of circles) {
      expect(Number(circle.getAttribute("cy"))).toBeLessThan(Number(axisY(figure)))
    }
  })

  it("中央値と2本の目標の線を同じ軸まで引き、値と単位を添えたラベルを付ける", () => {
    const { figure } = drawn({ target: [GOAL, { value: 2.5, label: "前回" }] })

    expect(within(figure).getByText("中央値 1.8 秒")).toBeDefined()
    expect(within(figure).getByText("目標 1.0 秒")).toBeDefined()
    expect(within(figure).getByText("前回 2.5 秒")).toBeDefined()
    const lines = referenceLines(figure)
    expect(lines).toHaveLength(3)
    expect(lines.map((line) => line.getAttribute("y2"))).toEqual(
      Array.from({ length: 3 }, () => axisY(figure)),
    )
  })

  it("測った順の軸では、点を測った回の順に左から並べ、中央値と2本の目標の線を横に引く", () => {
    const values = [180, 320, 178]
    const { figure } = drawn({
      values,
      axis: "order",
      target: [
        { value: 200, label: "目標" },
        { value: 190, label: "前回" },
      ],
    })
    const [highest = 0, ...others] = sortBy([...figure.querySelectorAll("circle")], (circle) =>
      Number(circle.getAttribute("cy")),
    ).map((circle) => Number.parseFloat(circle.getAttribute("cx") ?? ""))
    const lines = [...figure.querySelectorAll("line[data-line]")]

    expect(others).toHaveLength(values.length - 1)
    expect(highest).toBeGreaterThan(Math.min(...others))
    expect(highest).toBeLessThan(Math.max(...others))
    expect(lines.map((line) => line.getAttribute("data-line")).toSorted()).toEqual([
      "median",
      "secondTarget",
      "target",
    ])
    for (const line of lines) {
      expect(line.getAttribute("y1")).toBe(line.getAttribute("y2"))
    }
    expect(within(figure).getByText("前回 190 秒")).toBeDefined()
    expect(within(figure).getByText("測った順（回目）")).toBeDefined()
  })

  it("値の軸では、外れた点を外れの class で描き、1 本目の札に「外れ n 点」を出す", () => {
    const { figure } = drawn({ target: [{ value: 2, label: "目標" }], better: "down" })

    expect(figure.querySelectorAll("circle[class*='off-target']")).toHaveLength(2)
    expect(within(figure).getByText("・外れ 2 点")).toBeDefined()
  })

  it("測った順の軸では、外れた点の値の字と外れた回の目盛りの字を外れの class で描く", () => {
    const { figure } = drawn({
      values: [180, 320, 178, 190],
      axis: "order",
      target: [{ value: 200, label: "目標" }],
      better: "down",
    })
    const offTexts = [...figure.querySelectorAll("text[class*='off-target']")].map(
      (text) => text.textContent,
    )

    expect(figure.querySelectorAll("circle[class*='off-target']")).toHaveLength(1)
    expect(offTexts.toSorted()).toEqual(["2", "320"])
  })

  it("better を省くと、外れの class の点も字も描かない", () => {
    const { figure } = drawn({ target: [{ value: 2, label: "目標" }] })

    expect(figure.querySelector("[class*='off-target']")).toBeNull()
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
    expect(caption.textContent).toBe("図2 架空の起動の 10 回")
    expect(figure.compareDocumentPosition(caption)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
