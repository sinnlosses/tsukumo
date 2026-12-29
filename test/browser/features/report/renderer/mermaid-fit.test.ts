import { describe, expect, it, vi } from "vitest"

import { fitCompareDiagrams } from "../../../../../src/browser/features/report/renderer/mermaid-fit.ts"
import { typedElement } from "../../../../typed-element.ts"

describe("前後の図の並び方", () => {
  // jsdom は配置しないので、描いた幅を枠が積んでいるかで決めて返す。図の自然な幅は 1000（字は 16px）。
  function frameOf(className: string, widths: { side: number; stacked: number }): HTMLElement {
    const frame = document.createElement("div")
    frame.className = className
    for (let index = 0; index < 2; index += 1) {
      const node = document.createElement("pre")
      node.className = "mermaid-figure"
      node.dataset["processed"] = "true"
      node.innerHTML = `<svg viewBox="0 0 1000 400"></svg>`
      const svg = typedElement(node.querySelector("svg"), SVGElement, "図が <svg>")
      vi.spyOn(svg, "getBoundingClientRect").mockImplementation(() => {
        const width = frame.hasAttribute("data-stacked") ? widths.stacked : widths.side
        return new DOMRect(0, 0, width, width * 0.4)
      })
      frame.append(node)
    }
    return frame
  }

  const shrunk = (frame: HTMLElement): boolean =>
    frame.querySelector("pre[data-figure-shrunk]") !== null

  it.each([
    ["横に並べて 12px 以上なら横のまま", "report-compare-figure", 800, 900, false, false],
    ["下回り、積めば読めるなら積む", "report-compare-figure", 300, 900, true, false],
    ["積んでも下回る組は積んで拡大の印を出す", "report-compare-figure", 200, 500, true, true],
    ["積んでも大きくならないなら横のまま", "report-compare-figure", 300, 300, false, true],
    ["対等な2つは積まない", "report-compare-figure report-compare-versus", 300, 900, false, true],
  ])("%s", (_name, className, side, stacked, isStacked, isShrunk) => {
    const frame = frameOf(className, { side, stacked })
    fitCompareDiagrams(frame)
    expect(frame.hasAttribute("data-stacked")).toBe(isStacked)
    expect(shrunk(frame)).toBe(isShrunk)
  })

  it("帯の図も、小さい字で積む判定をして同じ縮尺にそろえ、印は付けない", () => {
    const frame = document.createElement("div")
    frame.className = "report-compare-figure"
    const svgs = [600, 500].map((natural) => {
      const figure = document.createElement("div")
      figure.innerHTML = `<svg data-graph="" viewBox="0 0 ${String(natural)} 200"><text style="font-size: 14px">架空</text></svg>`
      const svg = typedElement(figure.querySelector("svg"), SVGElement, "図が <svg>")
      vi.spyOn(svg, "getBoundingClientRect").mockImplementation(() => {
        const width = frame.hasAttribute("data-stacked") ? natural : natural / 2
        return new DOMRect(0, 0, width, width === natural ? 200 : 100)
      })
      frame.append(figure)
      // happy-dom は `min()` の幅を持てないので、指定した値は呼び出しで見る。
      return vi.spyOn(svg.style, "setProperty")
    })
    document.body.append(frame)

    fitCompareDiagrams(frame)

    expect(frame.hasAttribute("data-stacked")).toBe(true)
    expect(svgs.map((setProperty) => setProperty.mock.calls)).toEqual([
      [["width", "min(100%, 600px)"]],
      [["width", "min(100%, 500px)"]],
    ])
    expect(frame.querySelector("[data-figure-shrunk]")).toBeNull()
    frame.remove()
  })
})
