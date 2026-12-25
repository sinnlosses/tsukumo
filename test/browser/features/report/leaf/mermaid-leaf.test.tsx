import { cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { newLeafHtml, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"

vi.mock("../../../../../src/browser/features/report/renderer/vendor-script.ts", () => ({
  loadVendorScript: () => new Promise(() => {}),
  preloadVendorScript: () => {},
}))

beforeAll(async () => {
  stubIntersectionObserver(false)
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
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
