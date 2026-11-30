import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type Tone = "info" | "warn" | "ng" | "ask" | "memo"

function noteOf(tone: Tone, text: string) {
  return { id: "n1", component: "Note", tone, text, fold: "", aside: "" } as const
}

describe("Note の部品", () => {
  it("種類の名前が題の字として出る", () => {
    const labels = (["info", "warn", "ng", "ask"] as const).map((tone) => {
      const { container } = renderDirectLeaf(noteOf(tone, "架空"))
      const text = container.querySelector("[data-status]")?.textContent
      cleanup()
      return text
    })

    expect(labels).toEqual(["情報", "注意", "異常", "疑問"])
  })

  it("memo は何も描かない", () => {
    const { container } = renderDirectLeaf(noteOf("memo", "架空の覚え書き"), undefined, {
      ...PLAIN_LEAF_VALUE,
      mergedIntoPrevious: true,
    })

    expect(container.querySelector("[data-report-region]")?.children).toHaveLength(0)
  })

  it("字が空の Note は本文を描かず、fold つきでも畳まない", () => {
    const { container } = renderDirectLeaf({
      id: "n1",
      component: "Note",
      tone: "warn",
      text: "  ",
      fold: "架空の根拠",
      aside: "",
    })

    expect(container.querySelector("details")).toBeNull()
    expect(container.textContent?.trim()).toBe("")
  })
})
