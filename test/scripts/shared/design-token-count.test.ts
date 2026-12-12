import { describe, expect, it } from "vitest"

import {
  browserCssTotal,
  marginDeclarationCount,
  rawScaleReferenceCount,
} from "../../../scripts/shared/design-token-count.ts"

describe("marginDeclarationCount", () => {
  it.each([
    "margin: 0 0 var(--space-sm)",
    "margin-top: auto",
    "margin: calc(-1 * var(--space-2xs))",
    "margin-inline: auto",
  ])("数える: %s", (declaration) => {
    expect(marginDeclarationCount(`.a { ${declaration}; }`)).toBe(1)
  })

  it.each(["margin: 0", "margin-top: 0", "padding: var(--space-sm)"])(
    "数えない: %s",
    (declaration) => {
      expect(marginDeclarationCount(`.a { ${declaration}; }`)).toBe(0)
    },
  )

  it("コメントの中の宣言は数えない", () => {
    expect(marginDeclarationCount("/* margin-top: auto; */ .a { color: red; }")).toBe(0)
  })
})

describe("rawScaleReferenceCount", () => {
  it("生の --space-* を引く宣言を数える", () => {
    expect(rawScaleReferenceCount(".a { padding: var(--space-sm); gap: var(--space-xs); }")).toBe(2)
  })

  it("意味のトークンを引く宣言は数えない", () => {
    expect(rawScaleReferenceCount(".a { padding: var(--inset-md); }")).toBe(0)
  })

  it("コメントの中の宣言は数えない", () => {
    expect(rawScaleReferenceCount("/* gap: var(--space-xs); */ .a { color: red; }")).toBe(0)
  })
})

describe("browserCssTotal", () => {
  it("browser/ 配下の css だけを足し、theme.css と ts は除く", () => {
    const table = {
      "browser/a.module.css": ".a { margin: auto; }",
      "browser/b/b.module.css": ".b { margin: auto; margin-top: auto; }",
      "browser/styles/theme.css": ":root { margin: auto; }",
      "server/c.css": ".c { margin: auto; }",
      "browser/d.ts": "margin: auto;",
    }

    expect(browserCssTotal(table, marginDeclarationCount)).toBe(3)
  })
})
