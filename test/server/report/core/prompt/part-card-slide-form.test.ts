import { describe, expect, it } from "vitest"
import { z } from "zod"

import { partCardOf } from "../../../../../src/server/report/core/prompt/part-card.ts"
import { a2uiInputShape } from "../../../../../src/server/session-driver/adapter/sdk/sdk-report-tool.ts"
import type { ReportBodyForm } from "../../../../../src/shared/session/session-default.ts"
import { TOOL_EXPRESSIONS } from "../../../../fixture/sdk-tool.ts"

// 本文の組み方 `slides` の部品カード（ADR 0159 論点5）。`slides` で書けない部品と欄をカードに出さない。

const SLIDES_NAMES = (() => {
  const unknown = partCardOf("no-such-part", "slides")
  return unknown.text.split("引ける名前: ")[1]?.split(", ") ?? []
})()

function cardText(name: string): string {
  const card = partCardOf(name, "slides")
  if (card.kind !== "card") {
    throw new Error(`${name} のカードが組めなかった`)
  }
  return card.text
}

/** 見出しの行の次の行を JSON として読む。 */
function jsonAfter(text: string, heading: string): unknown {
  const lines = text.split("\n")
  const index = lines.findIndex((line) => line.startsWith(heading))
  return index < 0 ? undefined : JSON.parse(lines[index + 1] ?? "")
}

const CARD_SCHEMA = z.object({ properties: z.record(z.string(), z.unknown()) })

describe("partCardOf（slides）", () => {
  it("引ける名前に Slide があって Section が無く、Section は知らない部品になる", () => {
    expect(SLIDES_NAMES).toContain("Slide")
    expect(SLIDES_NAMES).not.toContain("Section")
    expect(partCardOf("Section", "slides").kind).toBe("unknown-component")
  })

  it.each(["Report", "Slide"])(
    "%s のカードに figure の欄が無く、注がスライドの語で言う",
    (name) => {
      const text = cardText(name)
      const schema = CARD_SCHEMA.parse(jsonAfter(text, "JSON Schema:"))

      expect(Object.keys(schema.properties)).not.toContain("figure")
      expect(Object.keys(schema.properties)).not.toContain("figureNone")
      expect(text).toContain("スライド")
    },
  )

  it("Report のカードは task の並びと checks の supports をスライドで言う", () => {
    const text = cardText("Report")

    expect(text).toContain("スライドをその種類の既定の並びで書く")
    expect(text).toContain("裏づけるスライド（Slide）の id")
    expect(text).not.toContain("sections のセクション")
  })

  it("Slide のカードの visual に、1枚目の visual が主役であることが載る", () => {
    expect(cardText("Slide")).toContain("1枚目のスライドの visual が主役")
  })

  it("引ける全部の名前のカードに、Section の部品が出ない", () => {
    const withSection = SLIDES_NAMES.filter((name) =>
      cardText(name).includes('"component":"Section"'),
    )

    expect(SLIDES_NAMES.length).toBeGreaterThan(30)
    expect(withSection).toEqual([])
  })

  // Stats の式を結ぶ例は sections でも items が3つに満たず入力の検査を通らないので、sections と同じ結果であることを見る。
  it("カードの例と式を結ぶ例は、slides の report の入力の検査を sections と同じだけ通る", () => {
    expect(rejectedExamples("slides")).toEqual(rejectedExamples("sections"))
  })
})

/** カードの例か式を結ぶ例のうち、その組み方の `report` の入力の検査を通らないものの「部品名 / 見出し」。 */
function rejectedExamples(reportBodyForm: ReportBodyForm): readonly string[] {
  const { components } = a2uiInputShape(TOOL_EXPRESSIONS, "chart", reportBodyForm)
  return SLIDES_NAMES.filter((name) => name !== "Slide").flatMap((name) => {
    const card = partCardOf(name, reportBodyForm)
    return ["例（", "式を結ぶ例"]
      .filter((heading) => {
        const example = jsonAfter(card.text, heading)
        return example !== undefined && !components.safeParse(example).success
      })
      .map((heading) => `${name} / ${heading}`)
  })
}
