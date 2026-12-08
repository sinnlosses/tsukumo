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

  it("graph の側は Graph と同じ描き分けで、一本道は側ごとにカードの連鎖と凡例になる", () => {
    const graphSide = (
      source: string,
      legend: readonly { tone: "a"; label: string }[],
    ): ComparePart["sides"][number] => ({
      kind: "graph",
      heading: "",
      direction: "LR",
      source,
      legend: [...legend],
    })
    const { container } = renderPart(
      codePart(
        "before-after",
        graphSide("架空の呼び手 -> 架空の送り先: 直に呼ぶ", []),
        graphSide("架空の呼び手 -> 架空の窓口 @a\n架空の窓口 -> 架空の送り先", [
          { tone: "a", label: "架空の色の意味" },
        ]),
      ),
    )
    const sideText = (side: "before" | "after") =>
      container.querySelector(`[data-side="${side}"]`)?.textContent ?? ""
    const cardsOf = (side: "before" | "after") =>
      [...container.querySelectorAll(`[data-side="${side}"] [aria-label="連鎖"] > li`)].flatMap(
        (item) => (item.getAttribute("aria-hidden") === "true" ? [] : [item.textContent]),
      )

    expect(cardsOf("before")).toEqual(["架空の呼び手", "架空の送り先"])
    expect(cardsOf("after")).toEqual(["架空の呼び手", "架空の窓口", "架空の送り先"])
    expect(sideText("before")).toContain("直に呼ぶ")
    expect(sideText("after")).toContain("架空の色の意味")
    expect(sideText("before")).not.toContain("架空の色の意味")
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
