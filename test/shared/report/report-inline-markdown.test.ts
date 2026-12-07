import { describe, expect, it } from "vitest"

import {
  fencedMarkdown,
  htmlInline,
  htmlInlineSegments,
  markdownInline,
  plainInlineMarkdown,
} from "../../../src/shared/report/report-inline-markdown.ts"

describe("report-inline-markdown", () => {
  it("フェンスは中のバッククォートより長くし、末尾の改行を1つ落とす", () => {
    expect(fencedMarkdown("diff src/dummy.ts", "-a\n+b\n")).toBe(
      "```diff src/dummy.ts\n-a\n+b\n```",
    )
    expect(fencedMarkdown("md", "```ts\nx\n```")).toBe("````md\n```ts\nx\n```\n````")
  })

  describe("行内の印", () => {
    it("Markdown に埋める文字では印を字のまま残し、HTML に埋める文字では素の文字へ畳む", () => {
      expect(markdownInline("架空の {{12 → 8}} 秒と {{3 / 5}}")).toBe(
        "架空の {{12 → 8}} 秒と {{3 / 5}}",
      )
      expect(htmlInline("架空の {{12 → 8}} 秒と {{3 / 5}}")).toBe("架空の 12 → 8 秒と 3/5")
      expect(htmlInlineSegments("`{{3 / 5}}` と {{3 / 5}} と {{x")).toEqual([
        { kind: "code", value: "{{3 / 5}}" },
        { kind: "text", value: " と 3/5 と {{x" },
      ])
    })
  })

  describe("plainInlineMarkdown", () => {
    it("inline code・太字・リンクの記法を外して素の字にする", () => {
      expect(plainInlineMarkdown("`a.ts` と **太字** と [出典](https://example.com/a)")).toBe(
        "a.ts と 太字 と 出典",
      )
    })

    it("inline code の中の ** と [ は外さない", () => {
      expect(plainInlineMarkdown("`**x** [y](z)`")).toBe("**x** [y](z)")
    })
  })

  describe("htmlInlineSegments", () => {
    it.each([
      [
        "`a` と `b < c` と  {{3 / 5}} と {{x",
        [
          { kind: "code", value: "a" },
          { kind: "text", value: " と " },
          { kind: "code", value: "b < c" },
          { kind: "text", value: " と 3/5 と {{x" },
        ],
      ],
      [
        "``架空 ` のコード`` の後ろ",
        [
          { kind: "code", value: "架空 ` のコード" },
          { kind: "text", value: " の後ろ" },
        ],
      ],
      ["コードの無い 1 行", [{ kind: "text", value: "コードの無い 1 行" }]],
      [
        "`先頭` と `末尾`",
        [
          { kind: "code", value: "先頭" },
          { kind: "text", value: " と " },
          { kind: "code", value: "末尾" },
        ],
      ],
    ])("code の中と外を、逃がさない字のまま順に分ける: %s", (text, segments) => {
      expect(htmlInlineSegments(text)).toEqual(segments)
    })

    it("空の字の部分は含めない", () => {
      expect(htmlInlineSegments("`a`")).toEqual([{ kind: "code", value: "a" }])
    })
  })

  describe("塊の文字の逃がし方", () => {
    it.each([
      [
        "inline code・太字・リンクはそのまま通す",
        "**架空の太字** と `a < b` と [架空のリンク](https://example.com)",
        "**架空の太字** と `a < b` と [架空のリンク](https://example.com)",
      ],
      [
        "改行を空白に畳み、inline code の外の < を逃がす",
        "架空の一行目\n  架空の<b>二行目</b>",
        "架空の一行目 架空の&lt;b>二行目&lt;/b>",
      ],
      ["行頭の見出しの記法を逃がす", "# 架空の見出し", "\\# 架空の見出し"],
      ["行頭の引用の記法を逃がす", "> 架空の引用", "\\> 架空の引用"],
      ["行頭の箇条書きの記法を逃がす", "- 架空の項目", "\\- 架空の項目"],
      ["行頭の番号付きの記法を逃がす", "1. 架空の手順", "1\\. 架空の手順"],
      ["行頭の表の記法を逃がす", "| 架空の列 |", "\\| 架空の列 |"],
      ["行頭の3連バッククォートのフェンスを逃がす", "```ts", "\\```ts"],
      ["行頭の区切り線の記法を逃がす", "---", "\\---"],
      [
        "行頭が3連バッククォートでも、同じ行にバッククォートがあればフェンスでなく inline code なので逃がさない",
        "```x``` と書く",
        "```x``` と書く",
      ],
    ])("%s", (_, source, expected) => {
      expect(markdownInline(source)).toBe(expected)
    })
  })
})
