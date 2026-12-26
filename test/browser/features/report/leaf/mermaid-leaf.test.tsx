import { cleanup, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { newLeafHtml, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"

const loadVendorScript = vi.hoisted(() => vi.fn<() => Promise<void>>(() => new Promise(() => {})))

vi.mock("../../../../../src/browser/features/report/renderer/vendor-script.ts", () => ({
  loadVendorScript,
  preloadVendorScript: () => {},
}))

/** テストの DOM には canvas が無く図の色を解けないので、色を読む2つのメソッドだけを差し替える。 */
function stubCanvas(): void {
  const fake = {
    fillRect: () => {},
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- 使う2つのメソッドだけの代役を、構造的に合わない canvas の文脈として差し込むため
  const context = fake as unknown as CanvasRenderingContext2D
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context)
}

beforeAll(async () => {
  stubIntersectionObserver(false)
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  stubIntersectionObserver(false)
})

function pair(source: string, title = "", fold = "", aside = "") {
  const block = { kind: "mermaid", title, source, fold, aside } as const
  const part = { id: "m1", component: "Mermaid", title, source, fold, aside } as const
  return { block, part }
}

describe("Mermaid の部品", () => {
  it("題つきの図は、番号と題を名前にした figure の中に拡大できる mermaid の枠を置く", () => {
    const { part } = pair("sequenceDiagram\n  A->>B: 架空", "架空の題")
    renderDirectLeaf(
      part,
      { kind: "none" },
      {
        captionNumber: { kind: "figure", ordinal: 1 },
        gutterNotes: [],
        mergedIntoPrevious: false,
      },
    )

    const figure = screen.getByRole("figure", { name: "図1 架空の題" })
    expect(within(figure).getByRole("button", { name: "この図を拡大" }).tagName).toBe("PRE")
  })

  it("描けなかったときに出す元の文は、書いた source のまま", async () => {
    stubCanvas()
    stubIntersectionObserver(true)
    loadVendorScript.mockRejectedValueOnce(new Error("架空の失敗"))
    const source = "sequenceDiagram\n  A->>: 宛先が無い\n  this is not mermaid"
    const { part } = pair(source)
    const view = renderDirectLeaf(
      part,
      { kind: "none" },
      {
        captionNumber: { kind: "figure", ordinal: 1 },
        gutterNotes: [],
        mergedIntoPrevious: false,
      },
    )

    await waitFor(() => {
      expect(view.container.querySelector("pre > code")?.textContent).toBe(`${source}\n`)
    })
  })

  it("fold は with-gutter の中で題つきの外枠ごと畳む", () => {
    const { block, part } = pair(
      "sequenceDiagram\n  A->>B: 架空",
      "架空の題",
      "架空の畳み",
      "架空の欄外注",
    )

    expect(newLeafHtml(block, part)).toMatch(
      /<div class="report-with-gutter"><div class="report-details"[^>]*>.*<span class="trigger">架空の畳み<\/span>.*<div class="body"><div class="report-details-body"><div [^>]*class="report-captioned"[^>]*>/,
    )
  })
})
