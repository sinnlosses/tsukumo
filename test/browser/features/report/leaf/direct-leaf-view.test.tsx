import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { directLeafElement } from "../../../../../src/browser/features/report/leaf/direct-leaf-view.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const PART: A2uiReportComponent = {
  id: "p1",
  component: "Paragraph",
  text: "架空の段落",
  fold: "",
  aside: "",
}

const NONE = { kind: "none" } as const

describe("directLeafElement", () => {
  it("直接描く部品名は要素を返し、Markdown は値があっても undefined", () => {
    const markdown = { id: "m1", component: "Markdown", markdown: "", fold: "", aside: "" } as const
    expect(
      directLeafElement({ part: PART, value: PLAIN_LEAF_VALUE, imageSource: NONE }),
    ).toBeDefined()
    expect(
      directLeafElement({ part: markdown, value: PLAIN_LEAF_VALUE, imageSource: NONE }),
    ).toBeUndefined()
  })

  it("値を渡して部品を描く", () => {
    const leaf = directLeafElement({ part: PART, value: PLAIN_LEAF_VALUE, imageSource: NONE })
    expect(render(<>{leaf}</>).container.textContent).toBe("架空の段落")
  })

  it("整形で落ちた内容部品（値が無い）は何も描かない", () => {
    const leaf = directLeafElement({ part: PART, imageSource: NONE })
    expect(render(<>{leaf}</>).container.textContent).toBe("")
  })
})
