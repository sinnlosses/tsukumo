import { describe, expect, it } from "vitest"

import type { A2uiReportComponent } from "../../../src/shared/report/a2ui-report-catalog.ts"
import type { KeyFigures } from "../../../src/shared/report/report-block-comparison.ts"
import type { LeafComponent, ReportSection } from "../../../src/shared/report/report-block.ts"
import { outlineLeafBlock, reportOutline } from "../../../src/shared/report/report-outline.ts"
import { tidyKeyFigures, tidyReportOutline } from "../../../src/shared/report/report-tidy.ts"

const CONCLUSION = "架空の結論。"

const markdown = (body: string): LeafComponent => ({
  kind: "markdown",
  markdown: body,
  fold: "",
  aside: "",
})
const text = (value: string): LeafComponent => ({ kind: "text", text: value, fold: "", aside: "" })

/** 逃げ道の部品1つだけの本文を整形し、残った中身を返す（部品ごと落ちたら空）。 */
const tidy = (body: string, conclusion = CONCLUSION): string =>
  tidyReportSections({
    conclusion,
    sections: [{ heading: "", blocks: [markdown(body)] }],
  })
    .flatMap((section) => section.blocks)
    .map((block) => (block.kind === "markdown" ? block.markdown : ""))
    .join("")

describe("tidyReportOutline（逃げ道の部品）", () => {
  it("落とすものが無ければ引数のまま返す（空行の連続も詰めない）", () => {
    const body = "## 架空の見出し\n\n架空の本文。\n\n\n\n- 架空の項目\n"

    expect(tidy(body)).toBe(body)
    expect(tidy("")).toBe("")
  })

  describe("conclusion を body の冒頭で繰り返している行", () => {
    it("冒頭の段落が conclusion と同じなら落とす（前後の空白と改行の位置は見ない）", () => {
      expect(tidy(`${CONCLUSION}\n\n架空の根拠。`)).toBe("架空の根拠。")
      expect(
        tidy(
          "\n  架空の結論その1。\n架空の結論その2。  \n\n架空の根拠。",
          "架空の結論その1。架空の結論その2。",
        ),
      ).toBe("架空の根拠。")
    })

    it("冒頭の段落の頭の行だけが conclusion と同じなら、その行だけを落とす", () => {
      expect(tidy(`${CONCLUSION}\n架空の続き。\n\n架空の根拠。`)).toBe(
        "架空の続き。\n\n架空の根拠。",
      )
    })

    it("冒頭でない繰り返し・一部だけの一致・記法で包んだ繰り返しは落とさない", () => {
      const repeatedLater = `架空の根拠。\n\n${CONCLUSION}`
      const partial = "架空の結論。ただし架空の条件つき。\n\n架空の根拠。"
      const quoted = `> ${CONCLUSION}\n\n架空の根拠。`
      const bold = `**${CONCLUSION}**\n\n架空の根拠。`

      expect(tidy(repeatedLater)).toBe(repeatedLater)
      expect(tidy(partial)).toBe(partial)
      expect(tidy(quoted)).toBe(quoted)
      expect(tidy(bold)).toBe(bold)
    })

    it("冒頭がフェンスなら、中身が conclusion と同じでも落とさない", () => {
      const fenced = `\`\`\`text\n${CONCLUSION}\n\`\`\`\n\n架空の根拠。`

      expect(tidy(fenced)).toBe(fenced)
    })
  })

  describe("前置き・締めの定型だけの行", () => {
    it("定型だけの行を落とす（句点の有無は見ない）", () => {
      expect(tidy("架空の根拠。\n\n以上です。")).toBe("架空の根拠。")
      expect(tidy("以下にまとめます。\n\n架空の根拠。\n\n何かあれば言ってください")).toBe(
        "架空の根拠。",
      )
    })

    it("段落の途中の行でも、行ぜんぶが定型なら落とす", () => {
      expect(tidy("架空の根拠。\n以上です。")).toBe("架空の根拠。")
    })

    it("定型に中身が続く行・定型を含むだけの行は落とさない", () => {
      const body =
        "以上です。架空の補足がひとつある。\n\n架空の設定は以上です。\n\n以上の3点を直した。"

      expect(tidy(body)).toBe(body)
    })

    it("フェンス・表・引用・箇条書きの中の定型は落とさない", () => {
      const fenced = "```text\n以上です。\n```"
      const table = "**架空の表**\n\n| 列 |\n| --- |\n| 以上です |"
      const quote = "> 以上です。"
      const list = "- 以上です"

      expect(tidy(fenced)).toBe(fenced)
      expect(tidy(table)).toBe(table)
      expect(tidy(quote)).toBe(quote)
      expect(tidy(list)).toBe(list)
    })
  })

  describe("中身の無い見出し", () => {
    it("末尾の見出し・同じか浅い見出しがすぐ続く見出しを落とす", () => {
      expect(tidy("架空の根拠。\n\n## 架空の空の節")).toBe("架空の根拠。")
      expect(tidy("## 架空の空の節\n\n## 架空の節\n\n架空の本文。")).toBe(
        "## 架空の節\n\n架空の本文。",
      )
      expect(
        tidy(
          "## 架空の節\n\n架空の本文。\n\n### 架空の空の小節\n\n## 架空の次の節\n\n架空の本文。",
        ),
      ).toBe("## 架空の節\n\n架空の本文。\n\n## 架空の次の節\n\n架空の本文。")
    })

    it("文字の無い見出しは、中身が続いても落とす", () => {
      expect(tidy("##\n\n架空の本文。")).toBe("架空の本文。")
      expect(tidy("###   \n架空の本文。")).toBe("架空の本文。")
    })

    it("小見出しがみな空で落ちた節は、親の見出しも落とす", () => {
      expect(tidy("架空の根拠。\n\n## 架空の親\n\n### 架空の空の子")).toBe("架空の根拠。")
    })

    it("定型の行を落として空になった節は、見出しも落とす", () => {
      expect(tidy("架空の根拠。\n\n## 架空の締めの節\n\n以上です。")).toBe("架空の根拠。")
    })

    it("深い見出しが続く見出し・中身がフェンスや HTML の塊だけの見出しは落とさない", () => {
      const nested = "## 架空の親\n\n### 架空の子\n\n架空の本文。"
      const fenced = "## 架空の節\n\n```text\n架空のコード\n```"
      const details =
        "## 架空の節\n\n<details><summary>架空の要約</summary>\n\n架空の本文。\n\n</details>"
      const insideHtml = '<div class="card">\n\n## 架空の案\n\n</div>'

      expect(tidy(nested)).toBe(nested)
      expect(tidy(fenced)).toBe(fenced)
      expect(tidy(details)).toBe(details)
      expect(tidy(insideHtml)).toBe(insideHtml)
    })

    it("フェンス・引用の中の見出しの形は見出しとして扱わない", () => {
      const fenced = "```markdown\n## 架空の空の節\n```"
      const quote = "> ## 架空の空の節"

      expect(tidy(fenced)).toBe(fenced)
      expect(tidy(quote)).toBe(quote)
    })
  })

  it("落とした行の前後の空行は1つに詰め、残りの空行はそのままにする", () => {
    expect(
      tidy("架空の根拠その1。\n\n以上です。\n\n架空の根拠その2。\n\n\n架空の根拠その3。"),
    ).toBe("架空の根拠その1。\n\n架空の根拠その2。\n\n\n架空の根拠その3。")
  })

  it("閉じていないフェンスは末尾まで続くものとして扱う", () => {
    const body = "架空の根拠。\n\n```text\n以上です。\n## 架空の空の節"

    expect(tidy(body)).toBe(body)
  })
})

describe("tidyReportOutline（塊と節）", () => {
  const tidySections = (sections: readonly ReportSection[]) =>
    tidyReportSections({ conclusion: CONCLUSION, sections })

  it("本文の冒頭の text の塊が conclusion と同じなら落とし、冒頭でなければ落とさない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [text(` ${CONCLUSION}`), text("架空の根拠。"), text(CONCLUSION)],
      },
    ]

    expect(tidySections(sections)).toEqual([
      { heading: "", blocks: [text("架空の根拠。"), text(CONCLUSION)] },
    ])
  })

  it("定型だけの text の塊を落とし、定型に中身が続く塊は落とさない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [text("架空の根拠。"), text("以上です。"), text("以上です。架空の補足。")],
      },
    ]

    expect(tidySections(sections)).toEqual([
      {
        heading: "",
        blocks: [text("架空の根拠。"), text("以上です。架空の補足。")],
      },
    ])
  })

  it("塊の残らない節は見出しごと落とし、ほかの種類の塊はそのまま残す", () => {
    const note: LeafComponent = {
      kind: "note",
      tone: "memo",
      text: "以上です。",
      fold: "",
      aside: "",
    }
    const sections: readonly ReportSection[] = [
      {
        heading: "架空の節",
        blocks: [text("以上です。"), markdown("何かあれば言ってください。")],
      },
      { heading: "架空の次の節", blocks: [note] },
    ]

    expect(tidySections(sections)).toEqual([{ heading: "架空の次の節", blocks: [note] }])
  })

  it("落とすものが無ければ中身は引数のまま", () => {
    const sections: readonly ReportSection[] = [
      { heading: "架空の節", blocks: [text("架空の根拠。")] },
    ]

    expect(tidySections(sections)).toEqual(sections)
  })
})

/** 塊の節を `components` に組む（`text` は `Paragraph`、`markdown` は `Markdown`、`note` は `Note`）。 */
function componentsOf(sections: readonly ReportSection[]): readonly A2uiReportComponent[] {
  const leaves = sections.flatMap((section, sectionIndex) =>
    section.blocks.map((block, blockIndex): A2uiReportComponent => {
      const id = `leaf-${String(sectionIndex)}-${String(blockIndex)}`
      switch (block.kind) {
        case "text":
          return { id, component: "Paragraph", text: block.text, fold: "", aside: "" }
        case "markdown":
          return { id, component: "Markdown", markdown: block.markdown, fold: "", aside: "" }
        case "note":
          return {
            id,
            component: "Note",
            tone: block.tone,
            text: block.text,
            fold: "",
            aside: "",
          }
        default:
          throw new Error(`この組み立てが扱わない塊: ${block.kind}`)
      }
    }),
  )
  return [
    { id: "root", component: "Report", children: sections.map((_, index) => `s-${String(index)}`) },
    ...sections.map((section, index): A2uiReportComponent => ({
      id: `s-${String(index)}`,
      component: "Section",
      heading: section.heading,
      children: section.blocks.map(
        (_, blockIndex) => `leaf-${String(index)}-${String(blockIndex)}`,
      ),
    })),
    ...leaves,
  ]
}

/** 塊の節を内容部品にして整形し、整形後の内容部品を塊の節に戻す。 */
function tidyReportSections(report: {
  readonly conclusion: string
  readonly sections: readonly ReportSection[]
}): readonly ReportSection[] {
  const { outline } = tidyReportOutline({
    conclusion: report.conclusion,
    outline: reportOutline(componentsOf(report.sections)),
  })
  return outline.sections.map((section) => ({
    heading: section.kind === "section" ? section.heading : "",
    blocks: section.leaves.flatMap((leaf) => {
      const block = outlineLeafBlock(leaf)
      return block === undefined ? [] : [block]
    }),
  }))
}

describe("tidyReportOutline（落とした内容部品の ID）", () => {
  it("落とした内容部品の ID だけが集合に入り、整形で書き換えた内容部品の ID は入らない", () => {
    const sections: readonly ReportSection[] = [
      {
        heading: "架空の節",
        blocks: [text("以上です。"), markdown("以上です。\n\n架空の根拠。"), text("架空の本文。")],
      },
      { heading: "全部落ちる節", blocks: [markdown("")] },
    ]

    const tidied = tidyReportOutline({
      conclusion: CONCLUSION,
      outline: reportOutline(componentsOf(sections)),
    })

    expect([...tidied.droppedLeafIds].toSorted()).toEqual(["leaf-0-0", "leaf-1-0"])
    expect(tidied.outline.sections.map((section) => section.leaves.map((leaf) => leaf.id))).toEqual(
      [["leaf-0-1", "leaf-0-2"]],
    )
  })
})

describe("tidyKeyFigures", () => {
  const card = (value: string, more: Partial<KeyFigures[number]> = {}): KeyFigures[number] => ({
    before: "",
    value,
    total: "",
    label: "架空の数",
    series: [],
    better: "",
    target: "",
    targetGap: "",
    change: "",
    ...more,
  })
  const checks = (...figures: readonly string[]) => figures.map((figure) => ({ figure }))

  it("checks の figure と同じ数のカードを落とし、残りは順を保つ", () => {
    const files = card("12 本")
    const options = card("3 案")

    expect(
      tidyKeyFigures(
        [card("8,224 件"), files, card("9分12秒"), options],
        checks("8224 件", "9 分 12 秒"),
      ),
    ).toEqual([files, options])
  })

  it("字の揺れ（桁区切りと空白）が違うだけなら重なりとして落とす", () => {
    expect(tidyKeyFigures([card("8,240 件")], checks("8240件"))).toEqual([])
    expect(tidyKeyFigures([card("8240 件")], checks("8,240 件"))).toEqual([])
  })

  it("figure が空か数字を含まないなら、同じ字のカードも落とさない", () => {
    const figures = [card(""), card("なし"), card("3 案")]

    expect(tidyKeyFigures(figures, checks("", "なし"))).toEqual(figures)
  })

  it("数か単位が違えば落とさない（2 件と 2 場面・2 件と 3 件）", () => {
    const figures = [card("2 件"), card("3 件"), card("12 件")]

    expect(tidyKeyFigures(figures, checks("2 場面", "4 件", "120 件"))).toEqual(figures)
  })

  it("前後・差・目標・推移を持つカードは重なっても落とさず、全体の数だけなら落とす", () => {
    const compared = [
      card("0 件", { before: "17 件" }),
      card("0 件", { change: "−17 件" }),
      card("0 件", { target: "0 件" }),
      card("0 件", { series: [3, 1, 0] }),
    ]

    expect(tidyKeyFigures([...compared, card("0 件", { total: "40 図" })], checks("0 件"))).toEqual(
      compared,
    )
  })
})
