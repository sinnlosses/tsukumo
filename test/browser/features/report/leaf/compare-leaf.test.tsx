import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { PairView } from "../../../../../src/browser/features/report/domain/pair-view.ts"
import { directLeafElement } from "../../../../../src/browser/features/report/leaf/direct-leaf-view.tsx"
import { PairViewContext } from "../../../../../src/browser/features/report/leaf/pair-view-context.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type ComparePart = Extract<A2uiReportComponent, { readonly component: "Compare" }>

type PointsSide = { kind: "points"; heading: string; points: string[] }

function pointsPart(sides: PointsSide[]): ComparePart {
  return {
    id: "c1",
    component: "Compare",
    title: "",
    relation: "versus",
    sides,
    fold: "",
    aside: "",
  }
}

const SIDES: PointsSide[] = [
  { kind: "points", heading: "架空の案A", points: ["架空の利点", "架空の `a.ts` の欠点"] },
  { kind: "points", heading: "架空の案B", points: ["架空の別の点"] },
]

const MANY_POINTS: PointsSide[] = [
  {
    kind: "points",
    heading: "架空の案A",
    points: Array.from({ length: 12 }, (_, index) => `架空の点${String(index + 1)}`),
  },
  { kind: "points", heading: "架空の案B", points: ["架空の別の点"] },
]

type CodeSide = Extract<ComparePart["sides"][number], { readonly kind: "code" }>

function codePart(
  relation: ComparePart["relation"],
  before: ComparePart["sides"][number],
  after: ComparePart["sides"][number],
): ComparePart {
  return {
    id: "c1",
    component: "Compare",
    title: "",
    relation,
    sides: [before, after],
    fold: "",
    aside: "",
  }
}

const renderPart = (part: ComparePart) => renderDirectLeaf(part)

type GraphSide = Extract<ComparePart["sides"][number], { readonly kind: "graph" }>

type SvgSide = Extract<ComparePart["sides"][number], { readonly kind: "svg" }>

function graphSide(
  source: string,
  legend: GraphSide["legend"],
  direction: GraphSide["direction"] = "LR",
): GraphSide {
  return { kind: "graph", heading: "", direction, source, legend }
}

function svgSide(legend: SvgSide["legend"]): SvgSide {
  return {
    kind: "svg",
    heading: "",
    width: 200,
    height: 100,
    shapes: [{ kind: "text", x: 10, y: 30, text: "架空の字", anchor: "start" }],
    legend,
  }
}

function legendLabels(container: HTMLElement): readonly (string | null)[] {
  return Array.from(
    container.querySelectorAll("[data-figure-legend] > *"),
    (item) => item.textContent,
  )
}

describe("Compare の部品", () => {
  it("見出しの inline code は code の要素で描き、見出しと箇条の太字の記号は字のまま残す", () => {
    const { container } = renderPart(
      pointsPart([
        { kind: "points", heading: "`x`", points: ["**y**"] },
        { kind: "points", heading: "**A**", points: ["架空"] },
      ]),
    )
    const headings = [...container.querySelectorAll(".report-compare-heading")]

    expect(headings[0]?.querySelector("code")?.textContent).toBe("x")
    expect(headings[1]?.textContent).toBe("**A**")
    expect(container.querySelector("li")?.textContent).toBe("**y**")
    expect(container.querySelector("strong")).toBeNull()
  })

  it("12 項目の箇条は 10 項目で切り、「ほか 2 件」を押すと全部出る", () => {
    const { container } = renderPart(pointsPart(MANY_POINTS))

    expect(container.querySelectorAll("li")).toHaveLength(12 - 2 + 1 + 1)
    fireEvent.click(screen.getByRole("button", { name: /ほか 2 件/ }))
    expect(container.querySelectorAll("li")).toHaveLength(12 + 1)
  })

  it("入力の見出しと箇条の字が全部描画に残る（期待する字が欠けたら落ちる）", () => {
    const { container } = renderPart(pointsPart(SIDES))
    const text = container.textContent ?? ""
    const expected = SIDES.flatMap((side) => [
      side.heading,
      ...side.points.map((p) => p.replaceAll("`", "")),
    ])

    expect(expected.filter((word) => !text.includes(word))).toEqual([])
  })

  describe("両側が code", () => {
    const BEFORE_YAML: CodeSide = {
      kind: "code",
      heading: "",
      language: "yaml",
      source: "retry:\n  max: 3\n  backoff: 200ms\ntimeout: 5s\n",
    }
    const AFTER_YAML: CodeSide = {
      kind: "code",
      heading: "",
      language: "yaml",
      source: "retry:\n  max: 5\n  backoff: 200ms\n  jitter: true\ntimeout: 5s\n",
    }

    const LEGEND_BEFORE = "変えた行（前）"

    function sideRows(container: HTMLElement, side: "before" | "after"): Element[] {
      return Array.from(container.querySelectorAll(`[data-side="${side}"] pre code > span`))
    }

    it("前後なら、変えた行・足した行に印、向かいに空の行、足した行に「新設」の札、図の下に凡例が出る", () => {
      const { container } = renderPart(codePart("before-after", BEFORE_YAML, AFTER_YAML))

      expect(sideRows(container, "before").map((row) => row.getAttribute("data-compare"))).toEqual([
        null,
        "before",
        null,
        "gap",
        null,
      ])
      expect(sideRows(container, "after").map((row) => row.getAttribute("data-compare"))).toEqual([
        null,
        "after",
        null,
        "added",
        null,
      ])
      expect(screen.getAllByText("新設")).toHaveLength(1)
      expect(sideRows(container, "after")[3]?.textContent).toBe("  jitter: true新設")
      expect(screen.getByText(LEGEND_BEFORE)).toBeTruthy()
      expect(screen.getByText("変えた・足した行（後）")).toBeTruthy()
    })

    it("対等な2つなら印も凡例も無い", () => {
      const { container } = renderPart(codePart("versus", BEFORE_YAML, AFTER_YAML))

      expect(container.querySelector("[data-compare]")).toBeNull()
      expect(screen.queryByText(LEGEND_BEFORE)).toBeNull()
    })

    it("前後で片側だけが code なら印も凡例も無い", () => {
      const points: ComparePart["sides"][number] = {
        kind: "points",
        heading: "",
        points: ["架空の点"],
      }
      const { container } = renderPart(codePart("before-after", points, AFTER_YAML))

      expect(container.querySelector("[data-compare]")).toBeNull()
      expect(screen.queryByText(/行（後）/)).toBeNull()
    })

    it("前後で全部同じなら凡例を出さない", () => {
      renderPart(codePart("before-after", BEFORE_YAML, BEFORE_YAML))

      expect(screen.queryByText(/行（[前後]）/)).toBeNull()
    })
  })

  it.each(["LR", "TD"] as const)(
    "%s の一本道の graph は、両側とも mermaid で描き、凡例は箱の下に出る",
    (direction) => {
      const { container } = renderPart(
        codePart(
          "before-after",
          graphSide("架空の呼び手 -> 架空の送り先: 直に呼ぶ", [], direction),
          graphSide(
            "架空の呼び手 -> 架空の窓口 @a\n架空の窓口 -> 架空の送り先",
            [{ tone: "a", label: "架空の色の意味" }],
            direction,
          ),
        ),
      )

      expect(container.querySelectorAll("[data-side] pre")).toHaveLength(2)
      expect(container.querySelector('[aria-label="連鎖"]')).toBeNull()
      expect(legendLabels(container)).toEqual(["架空の色の意味"])
    },
  )

  it("片側の主経路が6段なら、5段の側も帯で描く", () => {
    const chain = (count: number): string =>
      Array.from(
        { length: count - 1 },
        (_, at) => `架空${String(at)} -> 架空${String(at + 1)}`,
      ).join("\n")

    const { container } = renderPart(
      codePart("before-after", graphSide(chain(5), []), graphSide(chain(6), [])),
    )

    expect(container.querySelectorAll("[data-side] svg[data-graph]")).toHaveLength(2)
    expect(container.querySelector("[data-side] pre")).toBeNull()
  })

  it("読めない行が残った側の graph にだけ、その行数を側の中に出す", () => {
    const { container } = renderPart(
      codePart("before-after", graphSide("甲 -> 乙", []), graphSide("甲 -> 乙\n甲 => 丙", [])),
    )

    expect(container.querySelector('[data-side="before"]')?.textContent).not.toContain(
      "読めなかった行",
    )
    expect(container.querySelector('[data-side="after"]')?.textContent).toContain(
      "読めなかった行 1 行",
    )
  })

  describe("両側の図の凡例", () => {
    it.each([
      [
        "graph",
        graphSide("甲 -> 乙 @a", [{ tone: "a", label: "前の色" }]),
        graphSide("甲 -> 乙 @b", [{ tone: "b", label: "後の色" }]),
      ],
      ["svg", svgSide([{ tone: "a", label: "前の色" }]), svgSide([{ tone: "b", label: "後の色" }])],
    ])("%s の凡例は側の中に置かず、2つの箱の直後に前 → 後の順で1つだけ出す", (_, before, after) => {
      const { container } = renderPart(codePart("versus", before, after))
      const legends = container.querySelectorAll("[data-figure-legend]")

      expect(container.querySelector("[data-side] [data-figure-legend]")).toBeNull()
      expect(legends).toHaveLength(1)
      expect(legends[0]?.previousElementSibling?.querySelectorAll("[data-side]")).toHaveLength(2)
      expect(legendLabels(container)).toEqual(["前の色", "後の色"])
    })

    it("見本も字も同じ項目は1つにまとめ、色か字が違う項目は両方残す", () => {
      const { container } = renderPart(
        codePart(
          "before-after",
          graphSide("+ 甲\n甲 -> 乙", [
            { tone: "a", label: "同じ" },
            { tone: "b", label: "色違い" },
            { tone: "c", label: "前の字" },
          ]),
          graphSide("+ 甲\n甲 -> 乙", [
            { tone: "a", label: "同じ" },
            { tone: "d", label: "色違い" },
            { tone: "c", label: "後の字" },
          ]),
        ),
      )

      expect(legendLabels(container)).toEqual([
        "足した",
        "同じ",
        "色違い",
        "前の字",
        "色違い",
        "後の字",
      ])
    })

    it("同じ色と字でも、見本の見た目が違う graph と svg の項目は両方残す", () => {
      const { container } = renderPart(
        codePart(
          "versus",
          graphSide("甲 -> 乙 @a", [{ tone: "a", label: "同じ" }]),
          svgSide([{ tone: "a", label: "同じ" }]),
        ),
      )

      expect(legendLabels(container)).toEqual(["同じ", "同じ"])
    })
  })

  describe("対の札", () => {
    const side = (heading: string, point: string): PointsSide => ({
      kind: "points",
      heading,
      points: [point],
    })

    it("前後で見出しがあれば札は見出しだけになる", () => {
      renderPart(
        codePart(
          "before-after",
          side("架空の今", "架空の点1"),
          side("架空の採ったあと", "架空の点2"),
        ),
      )
      expect(screen.getByText("架空の今")).toBeTruthy()
      expect(screen.getByText("架空の採ったあと")).toBeTruthy()
      expect(screen.queryByText(/前|後/)).toBeNull()
    })

    it("前後で見出しが無ければ「前」「後」のままになる", () => {
      renderPart(codePart("before-after", side("", "架空の点1"), side("", "架空の点2")))
      expect(screen.getByText("前")).toBeTruthy()
      expect(screen.getByText("後")).toBeTruthy()
    })

    it("対等な2つは見出しそのもので、無ければ札を出さない", () => {
      renderPart(codePart("versus", side("架空の案A", "架空の点1"), side("", "架空の点2")))
      expect(screen.getByText("架空の案A")).toBeTruthy()
      expect(screen.queryByText("前")).toBeNull()
      expect(screen.queryByText("左")).toBeNull()
    })
  })

  describe("紙の見せ方（PairViewContext）", () => {
    const pointsSide = (heading: string): PointsSide => ({
      kind: "points",
      heading,
      points: [`${heading}の点`],
    })
    const imageSide = (heading: string): ComparePart["sides"][number] => ({
      kind: "image",
      heading,
      path: "架空.png",
    })
    const BEFORE_YAML: CodeSide = {
      kind: "code",
      heading: "前の見出し",
      language: "yaml",
      source: "a: 1\n",
    }
    const AFTER_YAML: CodeSide = {
      kind: "code",
      heading: "後の見出し",
      language: "yaml",
      source: "a: 2\n",
    }

    function renderWithView(part: ComparePart, view: PairView) {
      const leaf = directLeafElement({
        part,
        value: { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: 1 } },
        imageSource: { kind: "none" },
      })
      if (leaf === undefined) {
        throw new Error("Compare を直接描かない")
      }
      return render(
        <PairViewContext
          value={{
            view,
            setView: () => undefined,
            ownerId: undefined,
            labels: { after: "後だけ", before: "前だけ" },
          }}
        >
          <div data-report-region="section">{leaf}</div>
        </PairViewContext>,
      )
    }

    it("コードの対は「後だけ」で後の側と矢印なし、「前だけ」で前の側だけになる", () => {
      const part = codePart("before-after", BEFORE_YAML, AFTER_YAML)
      const after = renderWithView(part, "after")
      expect(after.container.querySelector('[data-side="before"]')).toBeNull()
      expect(after.container.querySelector('[data-side="after"]')).not.toBeNull()
      expect(after.container.textContent).not.toContain("→")
      cleanup()
      const before = renderWithView(part, "before")
      expect(before.container.querySelector('[data-side="after"]')).toBeNull()
      expect(before.container.querySelector('[data-side="before"]')).not.toBeNull()
    })

    it("図の対の凡例は、見えている側の項目だけになる", () => {
      const part = codePart(
        "before-after",
        graphSide("甲 -> 乙 @a", [{ tone: "a", label: "前の色" }]),
        graphSide("甲 -> 乙 @b", [{ tone: "b", label: "後の色" }]),
      )

      expect(legendLabels(renderWithView(part, "before").container)).toEqual(["前の色"])
      cleanup()
      expect(legendLabels(renderWithView(part, "after").container)).toEqual(["後の色"])
    })

    it("箇条の対も選んだ側だけになり、「並べる」なら両側と矢印が出る", () => {
      const part = codePart("before-after", pointsSide("今"), pointsSide("採ったあと"))
      const only = renderWithView(part, "after")
      expect(only.container.textContent).toContain("採ったあとの点")
      expect(only.container.textContent).not.toContain("今の点")
      cleanup()
      const side = renderWithView(part, "side")
      expect(side.container.textContent).toContain("今の点")
      expect(side.container.textContent).toContain("→")
    })

    it("画像の対は片側だけになり、見せ方の押しボタンが出ない", () => {
      const part = codePart("before-after", imageSide("今"), imageSide("採ったあと"))
      const only = renderWithView(part, "before")
      expect(only.container.querySelector('[data-side="after"]')).toBeNull()
      expect(only.container.querySelector("[data-pair-view='before']")).not.toBeNull()
      expect(screen.queryByRole("group", { name: "見せ方" })).toBeNull()
    })

    it("対等な対（versus）は見せ方が効かない", () => {
      const part = codePart("versus", pointsSide("案A"), pointsSide("案B"))
      const only = renderWithView(part, "after")
      expect(only.container.textContent).toContain("案Aの点")
      expect(only.container.textContent).toContain("案Bの点")
    })
  })
})
