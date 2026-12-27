import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { SvgZoom } from "../../../../../src/browser/features/report/renderer/figure-zoom.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

function svgOf(markup: string): SVGSVGElement {
  const host = document.createElement("div")
  host.innerHTML = markup
  const svg = host.querySelector("svg")
  if (svg === null) {
    throw new Error("svg が無い")
  }
  return svg
}

function zoomedSource(svg: SVGSVGElement): string {
  render(<SvgZoom svg={svg} onClose={() => {}} />)
  return screen.getByRole("img", { name: "図" }).getAttribute("src") ?? ""
}

function decoded(url: string): string {
  return decodeURIComponent(url.slice(url.indexOf(",") + 1))
}

/** 図を押して開いた拡大の画像の svg。 */
function openedImage(figure = screen.getByRole("button", { name: "この図を拡大" })): Element {
  fireEvent.click(figure)
  const src = screen.getByRole("img", { name: "図" }).getAttribute("src") ?? ""
  return new DOMParser().parseFromString(decoded(src), "image/svg+xml").documentElement
}

/** 画像の根の直下の字（図の字は入れ子の `<svg>` の中にある）。 */
function legendTexts(image: Element): readonly (string | null)[] {
  return Array.from(image.querySelectorAll(":scope > text"), (text) => text.textContent)
}

function graphPart(
  source: string,
  legend: readonly { tone: "a" | "b"; label: string }[],
): Extract<A2uiReportComponent, { readonly component: "Graph" }> {
  return {
    id: "g1",
    component: "Graph",
    title: "架空の図",
    direction: "LR",
    legend: [...legend],
    source,
    fold: "",
    aside: "",
  }
}

const FOLD = [
  "入口 | 架空の呼び出し",
  "+ 検査",
  "判定 | 関門",
  "通過",
  "記録",
  "整形",
  "描画",
  "出口",
  "入口 -> 検査",
  "検査 -> 判定",
  "判定 -> 通過",
  "通過 -> 記録",
  "記録 -> 整形",
  "整形 -> 描画",
  "描画 -> 出口",
  "検査 <- 判定: 違反あり",
].join("\n")

const MERMAID = "甲 -> 乙\n甲 -> 丙\n+ 丁\n丙 -> 丁"

const TONES = [
  { tone: "a", label: "架空の色" },
  { tone: "b", label: "別の色" },
] as const

function svgPart(
  legend: readonly { tone: "a" | "b"; label: string }[],
): Extract<A2uiReportComponent, { readonly component: "Svg" }> {
  return {
    id: "s1",
    component: "Svg",
    title: "架空の座標の図",
    width: 200,
    height: 100,
    shapes: [{ kind: "text", x: 10, y: 30, text: "架空の字", anchor: "start" }],
    legend: [...legend],
    fold: "",
    aside: "",
  }
}

function pageLegend(container: HTMLElement): readonly (string | null)[] {
  return Array.from(
    container.querySelectorAll("[data-figure-legend] > *"),
    (item) => item.textContent,
  )
}

describe("SvgZoom", () => {
  it("svg を viewBox の幅と高さを実寸にした data URL で見せ、max-width を外す", () => {
    const url = zoomedSource(
      svgOf(
        `<svg viewBox="0 0 160 720" width="100%" style="max-width: 160px"><rect width="1" height="1"></rect></svg>`,
      ),
    )

    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true)
    const text = decoded(url)
    expect(text).toContain('width="160"')
    expect(text).toContain('height="720"')
    expect(text).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(text).not.toContain("max-width")
  })

  it("ラベルの字に、ページで当たっている書体と大きさを書く", () => {
    const svg = svgOf(
      `<svg viewBox="0 0 100 40"><g><text style="font-family: Fictional Sans">架空のラベル</text></g></svg>`,
    )
    document.body.append(svg)

    const copy = new DOMParser().parseFromString(
      decoded(zoomedSource(svg)),
      "image/svg+xml",
    ).documentElement
    svg.remove()

    const label = copy.querySelector("text")?.getAttribute("style")
    expect(label).toContain('font-family:"Fictional Sans"')
    expect(label).toContain("font-size:")
  })

  it("字の縁取りを字の下に描く順を写し、根に面の色の地を敷く", () => {
    const svg = svgOf(
      `<svg viewBox="0 0 100 40" style="--surface: #123456"><text style="paint-order: stroke; stroke: #123456">架空の字</text></svg>`,
    )
    document.body.append(svg)

    const copy = new DOMParser().parseFromString(
      decoded(zoomedSource(svg)),
      "image/svg+xml",
    ).documentElement
    svg.remove()

    expect(copy.querySelector("text")?.getAttribute("style")).toContain("paint-order:stroke")
    expect(copy.getAttribute("style")).toContain("background-color:#123456")
  })

  it("viewBox が無い svg は測った大きさを使う", () => {
    const text = decoded(zoomedSource(svgOf(`<svg width="50" height="40"></svg>`)))

    expect(text).toContain('width="')
    expect(text).toContain('height="')
  })

  it("帯の配置の `graph` の画像に、ページの凡例の字が同じ順で入り、図の下に高さが足される", () => {
    const { container } = renderDirectLeaf(graphPart(FOLD, TONES))
    const figureHeight = Number(
      container.querySelector("svg[data-graph]")?.getAttribute("viewBox")?.split(" ")[3],
    )
    const image = openedImage()

    expect(legendTexts(image)).toEqual(pageLegend(container))
    expect(legendTexts(image)).toEqual(
      expect.arrayContaining(["足した", "戻り道", "架空の色", "別の色"]),
    )
    expect(Number(image.getAttribute("height"))).toBeGreaterThan(figureHeight)
    expect(image.querySelector(":scope > svg[data-graph]")).not.toBeNull()
    expect(image.querySelector(':scope > line[style*="stroke-dasharray:10 4 2 4"]')).not.toBeNull()
  })

  it("mermaid の描き方の `graph` の画像にも、ページの凡例の字が同じ順で入る", () => {
    const { container } = renderDirectLeaf(graphPart(MERMAID, TONES))
    const figure = container.querySelector("pre.mermaid-figure")
    if (figure === null) {
      throw new Error("mermaid の図が無い")
    }
    figure.innerHTML = `<svg viewBox="0 0 100 40"></svg>`

    const image = openedImage()

    expect(legendTexts(image)).toEqual(pageLegend(container))
    expect(legendTexts(image)).toContain("架空の色")
  })

  it("`svg` の図の画像に、`legend` の字が同じ順で入る", () => {
    renderDirectLeaf(svgPart(TONES))

    const image = openedImage()

    expect(legendTexts(image)).toEqual(["架空の色", "別の色"])
    expect(image.querySelectorAll(":scope > rect")).toHaveLength(2)
  })

  it("`Compare` の側の図の画像に、2つの箱の下の凡例と同じ字が同じ順で入る", () => {
    const side = (part: ReturnType<typeof svgPart>) => ({
      kind: "svg" as const,
      heading: "",
      width: part.width,
      height: part.height,
      shapes: part.shapes,
      legend: part.legend,
    })
    const { container } = renderDirectLeaf({
      id: "c1",
      component: "Compare",
      title: "架空の見比べ",
      relation: "before-after",
      sides: [
        side(svgPart([{ tone: "a", label: "前の色" }])),
        side(svgPart([{ tone: "b", label: "後の色" }])),
      ],
      fold: "",
      aside: "",
    })
    const [, after] = screen.getAllByRole("button", { name: "この図を拡大" })
    if (after === undefined) {
      throw new Error("後の側の図が無い")
    }

    const image = openedImage(after)

    expect(pageLegend(container)).toEqual(["前の色", "後の色"])
    expect(legendTexts(image)).toEqual(pageLegend(container))
  })

  it("ページで項目の字が折り返していても、画像では1行の字の幅で次の項目を置く", () => {
    const label = "架空の長い凡例の字".repeat(3)
    renderDirectLeaf(
      svgPart([
        { tone: "a", label },
        { tone: "b", label: "別の色" },
      ]),
    )
    // 折り返した後の狭くて高い箱。
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 60, 90))

    const image = openedImage()

    const [first] = image.querySelectorAll(":scope > text")
    const [, secondMark] = image.querySelectorAll(":scope > rect")
    const firstEnd = Number(first?.getAttribute("x")) + label.length * 12
    const sameRow = secondMark?.getAttribute("y") === String(Number(first?.getAttribute("y")) - 5)
    expect(sameRow && Number(secondMark?.getAttribute("x")) < firstEnd).toBe(false)
    expect(firstEnd).toBeLessThanOrEqual(Number(image.getAttribute("width")))
    expect(Number(image.getAttribute("height"))).toBeLessThan(200)
  })

  it("「PNG で保存」は、凡例を足した拡大の画像そのものを描く", async () => {
    renderDirectLeaf(svgPart(TONES))
    openedImage()
    const shown = screen.getByRole("img", { name: "図" }).getAttribute("src")
    const drawn: string[] = []
    vi.stubGlobal(
      "Image",
      class {
        set src(value: string) {
          drawn.push(value)
        }
        decode(): Promise<void> {
          return Promise.reject(new Error("描かない"))
        }
      },
    )

    fireEvent.click(screen.getByRole("button", { name: "PNG で保存" }))
    await screen.findByRole("alert")
    vi.unstubAllGlobals()

    expect(drawn).toEqual([shown])
  })

  it("凡例の無い図の画像は、図の `<svg>` だけのまま", () => {
    renderDirectLeaf(svgPart([]))

    const image = openedImage()

    expect(image.getAttribute("viewBox")).toBe("0 0 200 100")
    expect(image.getAttribute("height")).toBe("100")
    expect(image.querySelector(":scope > svg")).toBeNull()
  })
})
