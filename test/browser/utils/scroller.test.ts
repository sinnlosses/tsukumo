import { afterEach, describe, expect, it, vi } from "vitest"

import { scrollWithinDocument } from "../../../src/browser/utils/scroller.ts"

afterEach(() => {
  document.body.replaceChildren()
})

type Span = { readonly top: number; readonly height: number }

/**
 * 上端と高さを持ち、`scrollBy` を記録する転がる入れ物。
 * ブラウザと同じく、`instant` は呼んだ時点で `scrollTop` が範囲内で動き、`smooth` はまだ動かない。
 */
function scrollBox(span: Span, scrollHeight: number) {
  const element = document.createElement("div")
  element.style.overflowY = "auto"
  element.getBoundingClientRect = () => DOMRect.fromRect({ y: span.top, height: span.height })
  const scrollBy = vi.fn<(options: ScrollToOptions) => void>(({ behavior, top = 0 }) => {
    if (behavior === "instant") {
      element.scrollTop = Math.min(Math.max(element.scrollTop + top, 0), scrollHeight - span.height)
    }
  })
  Object.defineProperties(element, {
    scrollBy: { value: scrollBy },
    scrollTop: { value: 0, writable: true },
    scrollHeight: { value: scrollHeight },
    clientHeight: { value: span.height },
    clientTop: { value: 0 },
  })
  return { element, scrollBy }
}

function target(span: Span): HTMLElement {
  const element = document.createElement("section")
  element.getBoundingClientRect = () => DOMRect.fromRect({ y: span.top, height: span.height })
  return element
}

describe("scrollWithinDocument", () => {
  it.each([
    { name: "下に出た要素は足をそろえる", span: { top: 500, height: 100 }, top: 200 },
    { name: "上に出た要素は頭をそろえる", span: { top: 40, height: 100 }, top: -60 },
    { name: "見えている要素は動かさない", span: { top: 150, height: 100 }, top: 0 },
    { name: "入れ物より高く下に出た要素は頭をそろえる", span: { top: 250, height: 500 }, top: 150 },
  ])("nearest: $name", ({ span, top }) => {
    const box = scrollBox({ top: 100, height: 300 }, 2000)
    box.element.scrollTop = 500
    const element = target(span)
    box.element.append(element)
    document.body.append(box.element)

    scrollWithinDocument(element, { block: "nearest", behavior: "smooth", upTo: "document" })

    expect(box.scrollBy).toHaveBeenCalledWith({ top, behavior: "smooth" })
  })

  it("document までは、内側が動くぶんを差し引いて外側の入れ物も動かし、scrollIntoView は呼ばない", () => {
    const outer = scrollBox({ top: 0, height: 400 }, 1000)
    const inner = scrollBox({ top: 300, height: 300 }, 900)
    const element = target({ top: 900, height: 100 })
    inner.element.append(element)
    outer.element.append(inner.element)
    document.body.append(outer.element)
    const scrollIntoView = vi.spyOn(element, "scrollIntoView")

    scrollWithinDocument(element, { block: "start", behavior: "instant", upTo: "document" })

    expect(inner.scrollBy).toHaveBeenCalledWith({ top: 600, behavior: "instant" })
    expect(outer.scrollBy).toHaveBeenCalledWith({ top: 300, behavior: "instant" })
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: "転がした位置から先頭へ戻すとき",
      scrolled: 100,
      span: { top: 200, height: 100 },
      innerTop: -100,
      outerTop: 300,
    },
    {
      name: "下の残りが送る量より少ないとき",
      scrolled: 500,
      span: { top: 900, height: 100 },
      innerTop: 600,
      outerTop: 800,
    },
  ])(
    "instant で $name も、外側は内側が実際に動くぶんだけ差し引く",
    ({ scrolled, span, innerTop, outerTop }) => {
      const outer = scrollBox({ top: 0, height: 400 }, 2000)
      outer.element.scrollTop = 200
      const inner = scrollBox({ top: 300, height: 300 }, 900)
      inner.element.scrollTop = scrolled
      const element = target(span)
      inner.element.append(element)
      outer.element.append(inner.element)
      document.body.append(outer.element)

      scrollWithinDocument(element, { block: "start", behavior: "instant", upTo: "document" })

      expect(inner.scrollBy).toHaveBeenCalledWith({ top: innerTop, behavior: "instant" })
      expect(outer.scrollBy).toHaveBeenCalledWith({ top: outerTop, behavior: "instant" })
    },
  )

  it("first-scroller は最初に転がる祖先だけを動かす", () => {
    const outer = scrollBox({ top: 0, height: 400 }, 1000)
    const inner = scrollBox({ top: 300, height: 300 }, 900)
    const element = target({ top: 900, height: 100 })
    inner.element.append(element)
    outer.element.append(inner.element)
    document.body.append(outer.element)

    scrollWithinDocument(element, { block: "start", behavior: "instant", upTo: "first-scroller" })

    expect(inner.scrollBy).toHaveBeenCalledWith({ top: 600, behavior: "instant" })
    expect(outer.scrollBy).not.toHaveBeenCalled()
  })
})
