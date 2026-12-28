import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { usePaperBeforePrint } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/hooks/use-paper-before-print.ts"

afterEach(() => {
  act(() => {
    window.dispatchEvent(new Event("afterprint"))
  })
  cleanup()
})

describe("usePaperBeforePrint", () => {
  it("紙が2枚あれば、どちらの遅延読み込みの画像も読ませる", () => {
    const root = document.createElement("div")
    root.innerHTML = `
      <section data-print="paper"><img alt="甲" loading="lazy"></section>
      <section data-print="paper"><img alt="乙" loading="lazy"></section>`
    renderHook(() => {
      usePaperBeforePrint({ current: root })
    })

    act(() => {
      window.dispatchEvent(new Event("beforeprint"))
    })

    expect(
      [...root.querySelectorAll("img")].map((image) => [image.alt, image.getAttribute("loading")]),
    ).toEqual([
      ["甲", "eager"],
      ["乙", "eager"],
    ])
  })
})
