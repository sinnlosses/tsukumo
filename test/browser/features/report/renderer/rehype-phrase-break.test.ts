import type { Element, ElementContent, Root } from "hast"
import { describe, expect, it } from "vitest"

import { rehypePhraseBreak } from "../../../../../src/browser/features/report/renderer/rehype-phrase-break.ts"

const SENTENCE = "架空の文章を確かめます。"

const element = (tagName: string, children: ElementContent[]): Element => ({
  type: "element",
  tagName,
  properties: {},
  children,
})

const textElement = (tagName: string) => element(tagName, [{ type: "text", value: SENTENCE }])

describe("rehypePhraseBreak", () => {
  it("入れ子の字には境目を置き、code・pre・svg の中と doctype は元のまま", () => {
    const skipped = [textElement("code"), textElement("pre"), textElement("svg")]
    const tree: Root = {
      type: "root",
      children: [{ type: "doctype" }, element("p", [textElement("strong"), ...skipped])],
    }

    const rewritten = rehypePhraseBreak()(tree)

    expect(rewritten.children).toMatchObject([
      { type: "doctype" },
      {
        children: [
          { children: expect.arrayContaining([expect.objectContaining({ tagName: "wbr" })]) },
          ...skipped,
        ],
      },
    ])
  })
})
