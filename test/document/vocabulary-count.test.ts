import { describe, expect, it } from "vitest"

import { stringLiteralTextsOf, type VocabularyHit, vocabularyHitsIn } from "./vocabulary-count.ts"

function rejected(spelling: string): VocabularyHit {
  return { category: "rejected", spelling }
}

function wagoVerb(spelling: string): VocabularyHit {
  return { category: "wagoVerb", spelling }
}

describe("vocabularyHitsIn", () => {
  it("地の文の差し戻しの段階の語と和語の動詞を返す", () => {
    expect(vocabularyHitsIn("この節で手順を確かめる。")).toEqual([
      rejected("節"),
      wagoVerb("確かめる"),
    ])
  })

  it("インラインコード・コードブロック・引用の中の語は数えない", () => {
    const markdown = [
      "`節` と `確かめる` は例。",
      "",
      "```",
      "この節で確かめる",
      "```",
      "",
      "> この節で確かめる",
    ].join("\n")

    expect(vocabularyHitsIn(markdown)).toEqual([])
  })

  it("句点か改行で分かれた別々の文の同じ語は、それぞれ1件と数える", () => {
    expect(vocabularyHitsIn("前の節を読む。次の節を読む。")).toEqual([
      rejected("節"),
      rejected("節"),
    ])
    expect(vocabularyHitsIn("前の節を読む\n次の節を読む")).toEqual([rejected("節"), rejected("節")])
  })
})

describe("stringLiteralTextsOf", () => {
  it("`+` の連なりの文字列をつないで1断片にし、文字列でない項の中とコメントは分けて扱う", () => {
    const source = [
      "// この節を確かめる",
      'const guide = "手順を確か" + "める" + labelOf("この節")',
    ].join("\n")

    const texts = stringLiteralTextsOf(source)

    expect(texts).toEqual(["手順を確かめる", "この節"])
    expect(texts.flatMap(vocabularyHitsIn)).toEqual([wagoVerb("確かめる"), rejected("節")])
  })

  it("テンプレートリテラルの地の部分をつないで1断片にし、埋め込みの式の中は別の断片にする", () => {
    const texts = stringLiteralTextsOf("const guide = `この節で${labelOf('前の節')}を確かめる`")

    expect(texts).toEqual(["この節でを確かめる", "前の節"])
    expect(texts.flatMap(vocabularyHitsIn)).toEqual([
      rejected("節"),
      wagoVerb("確かめる"),
      rejected("節"),
    ])
  })
})
