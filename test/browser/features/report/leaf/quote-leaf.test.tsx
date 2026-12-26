import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import type { LeafValue } from "../../../../../src/browser/domain/report/report-leaf-value.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import {
  dropPhraseBreaks,
  PLAIN_LEAF_VALUE,
  renderDirectLeaf,
} from "../../../../fixture/direct-leaf-compare.tsx"
import { firstFold } from "../../../../fixture/report-fold.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

function drawn(extra: {
  readonly text?: string
  readonly source?: string
  readonly fold?: string
  readonly value?: LeafValue
}) {
  const part = {
    id: "q1",
    component: "Quote",
    text: extra.text ?? "架空の引用",
    source: extra.source ?? "",
    fold: extra.fold ?? "",
    aside: "",
  } as const
  const { container } = renderDirectLeaf(part, undefined, extra.value)
  dropPhraseBreaks(container)
  return container
}

describe("Quote の部品", () => {
  it("文のインラインの記法（inline code・太字・リンク）が要素になる", () => {
    const container = drawn({ text: "架空の `a.ts` と **太字** と [出典](https://example.com/a)" })

    expect(container.querySelector("blockquote code")?.textContent).toBe("a.ts")
    expect(container.querySelector("blockquote strong")?.textContent).toBe("太字")
    expect(container.querySelector("blockquote a")?.getAttribute("href")).toBe(
      "https://example.com/a",
    )
  })

  it("出典があれば cite に「—」つきで出て、無ければ出ない", () => {
    const withSource = drawn({ source: "架空の出典" })
    expect(withSource.querySelector("blockquote")?.firstChild?.textContent).toBe("架空の引用")
    expect(withSource.querySelector("cite")?.textContent).toBe("— 架空の出典")
    cleanup()

    expect(drawn({}).querySelector("cite")).toBeNull()
  })

  it("文の改行は改行として描く（行ごとに br で区切る）", () => {
    const container = drawn({ text: "架空の1行目。\n架空の2行目。\n架空の3行目。" })

    const quote = container.querySelector("blockquote")
    expect(quote?.querySelectorAll("br")).toHaveLength(2)
    expect(quote?.textContent).toBe("架空の1行目。架空の2行目。架空の3行目。")
  })

  it("文が空白だけなら何も描かない", () => {
    expect(drawn({ text: "  ", source: "架空の出典" }).querySelector("blockquote")).toBeNull()
  })

  it("fold があれば畳みに入れ、欄外注は欄外注の列に付く", () => {
    const container = drawn({
      fold: "架空の根拠",
      value: { ...PLAIN_LEAF_VALUE, gutterNotes: [{ label: "", text: "架空の欄外注" }] },
    })

    const { trigger, content } = firstFold(container)
    expect(trigger?.textContent).toBe("架空の根拠")
    expect(content?.querySelector("blockquote")?.firstChild?.textContent).toBe("架空の引用")
    expect(container.querySelector("aside")?.textContent).toBe("架空の欄外注")
  })
})
