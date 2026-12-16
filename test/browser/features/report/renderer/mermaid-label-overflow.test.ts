import { describe, expect, it, vi } from "vitest"

import { clippedLabelCount } from "../../../../../src/browser/features/report/renderer/mermaid-label-overflow.ts"

function diagramOf(frames: readonly string[]): HTMLElement {
  const pre = document.createElement("pre")
  pre.innerHTML = `<svg>${frames
    .map((frame) => `<g class="node"><foreignObject ${frame}><div></div></foreignObject></g>`)
    .join("")}</svg>`
  return pre
}

function stubContentSize(size: { readonly height: number; readonly width: number }): void {
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(size.height)
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(size.width)
}

describe("clippedLabelCount", () => {
  it("中身が枠を超えた箱だけを数える", () => {
    const pre = diagramOf(['width="100" height="40"', 'width="100" height="80"'])
    stubContentSize({ height: 60, width: 100 })

    expect(clippedLabelCount(pre)).toBe(1)
  })

  it("丸めの誤差（1px）は切れと数えない", () => {
    const pre = diagramOf(['width="100" height="40"'])
    stubContentSize({ height: 41, width: 101 })

    expect(clippedLabelCount(pre)).toBe(0)
  })

  it("幅が超えた箱も数える", () => {
    const pre = diagramOf(['width="100" height="40"'])
    stubContentSize({ height: 40, width: 130 })

    expect(clippedLabelCount(pre)).toBe(1)
  })
})
