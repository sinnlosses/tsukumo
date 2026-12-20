import { describe, expect, it } from "vitest"
import { z } from "zod"

import { REPORT_FIELD_CARD_NOTES } from "../../../../../src/server/report/core/prompt/field-card-note.ts"
import { partCardOf } from "../../../../../src/server/report/core/prompt/part-card.ts"
import { a2uiStructureFaults } from "../../../../../src/server/report/core/rules/structure.ts"
import { REPORT_COMPONENT_SCHEMAS } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { descriptionsIn } from "../../../../fixture/json-schema-description.ts"

const ENTRIES = Object.entries(REPORT_COMPONENT_SCHEMAS)
const NAMES = ENTRIES.map(([name]) => name)

describe("partCardOf", () => {
  it.each(ENTRIES)("%s の例は、その部品を含み、どれもその部品の schema を通る", (name, schema) => {
    const example = examplesIn(cardText(name))

    const own = example.filter((part) => part.component === name)
    expect(own.length).toBeGreaterThan(0)
    expect(own.filter((part) => !schema.safeParse(part).success)).toEqual([])
  })

  it.each(ENTRIES)(
    "%s のカードは、部品の JSON Schema の説明を1つも落とさない（$defs の中も含む）",
    (name, schema) => {
      const descriptions = descriptionsIn(z.toJSONSchema(schema, { io: "input" }))

      expect(missing(descriptions, cardText(name))).toEqual([])
    },
  )

  it("説明の照合は、説明を1つ消したカードの欠けを見つける", () => {
    const descriptions = descriptionsIn(
      z.toJSONSchema(REPORT_COMPONENT_SCHEMAS.Report, { io: "input" }),
    )
    const removed = descriptions[0] ?? ""
    const text = cardText("Report").replace(JSON.stringify(removed).slice(1, -1), "")

    expect(removed).not.toBe("")
    expect(missing(descriptions, text)).toContain(removed)
  })

  it.each(Object.entries(REPORT_FIELD_CARD_NOTES))(
    "Report のカードに、欄 %s の細かい書き方が載る",
    (_field, note) => {
      expect(missing([note], cardText("Report"))).toEqual([])
    },
  )

  it.each([
    { name: "Graph", note: "1行1矢印。" },
    { name: "Table", note: "true で列の見出しを押して並べ替えられる" },
    { name: "Svg", note: "a〜e は区別の色、ok・warn・ng は状態の色" },
    { name: "ParameterSlider", note: "読み手が振る数のつまみ。" },
    { name: "Stats", note: "目標の値（value と同じ単位の数だけ。" },
  ] as const)(
    "$name の欄の書き方は、定義の JSON Schema に無くカードにだけ載る",
    ({ name, note }) => {
      const definition = JSON.stringify(
        z.toJSONSchema(REPORT_COMPONENT_SCHEMAS[name], { io: "input" }),
      )

      expect(definition).not.toContain(note)
      expect(cardText(name)).toContain(note)
    },
  )

  it.each([
    { name: "Graph", usage: "状態遷移もこれで書く" },
    { name: "Mermaid", usage: "graph で描けない時間の順だけに使用する" },
    { name: "Timeline", usage: "" },
  ] as const)(
    "$name のカードは、写し元の塊の使いどころを載せ、定義には載せない",
    ({ name, usage }) => {
      const definition = JSON.stringify(
        z.toJSONSchema(REPORT_COMPONENT_SCHEMAS[name], { io: "input" }),
      )
      const usageLine = cardText(name)
        .split("\n")
        .find((line) => line.startsWith("使いどころ: "))

      expect(usageLine).toContain(usage)
      expect(definition).not.toContain(usageLine?.slice("使いどころ: ".length) ?? "")
    },
  )

  it("使いどころを持たない部品のカードには、使いどころの行を出さない", () => {
    expect(cardText("Paragraph")).not.toContain("使いどころ: ")
  })

  it("$defs を持つ部品のカードは $defs ごと載せる", () => {
    for (const name of ["Compare", "Graph", "Svg"]) {
      expect(cardText(name)).toContain('"$defs"')
    }
  })

  it.each(["table", "graph", "files", ""])(
    "知らない名前 %j には、引ける名前の一覧を返す",
    (name) => {
      const card = partCardOf(name, "sections")

      expect(card.kind).toBe("unknown-component")
      for (const known of NAMES) {
        expect(card.text).toContain(known)
      }
    },
  )

  it.each(["Row", "Column", "Card", "Divider", "ChoicePicker"])(
    "外した基本の部品 %s は知らない部品として返る",
    (name) => {
      expect(partCardOf(name, "sections").kind).toBe("unknown-component")
    },
  )

  it.each(["ParameterSlider", "ParameterCheckBox", "Stats", "Paragraph", "Chart", "ChartGrid"])(
    "%s のカードに、式の書き方と式を結ぶ例が載り、例は構造の検査に通る",
    (name) => {
      const text = cardText(name)
      const heading = text.split("\n").findIndex((line) => line.startsWith("式を結ぶ例"))
      const parts = z.array(z.unknown()).parse(JSON.parse(text.split("\n")[heading + 1] ?? ""))

      expect(text).toContain("触れるレポート:")
      expect(heading).toBeGreaterThan(0)
      expect(JSON.stringify(parts)).toMatch(/"call":"(expr|format)"/)
      expect(a2uiStructureFaults(parts, "sections")).toEqual([])
    },
  )

  it("式を結ぶ例の無い部品のカードに、式の書き方と例の節は載らない", () => {
    expect(cardText("Table")).not.toContain("式を結ぶ例")
    expect(cardText("Table")).not.toContain("触れるレポート:")
  })

  it("Trace のカードに、状態と出力の欄と例が載る", () => {
    const text = cardText("Trace")

    expect(text).toContain('"status"')
    expect(text).toContain('"output"')
    expect(examplesIn(text)[0]?.component).toBe("Trace")
  })

  it("DescriptionList のカードに、名前と値の欄と例が載る", () => {
    const text = cardText("DescriptionList")

    expect(text).toContain('"term"')
    expect(text).toContain('"description"')
    expect(examplesIn(text)[0]?.component).toBe("DescriptionList")
  })
})

function cardText(name: string): string {
  const card = partCardOf(name, "sections")
  if (card.kind !== "card") {
    throw new Error(`${name} のカードが組めなかった`)
  }
  return card.text
}

/** カードの JSON のまま入った説明のうち、載っていないもの。 */
function missing(descriptions: readonly string[], text: string): readonly string[] {
  return descriptions.filter(
    (description) => !text.includes(JSON.stringify(description).slice(1, -1)),
  )
}

/** カードの「例」の次の行を JSON の配列として読む。 */
function examplesIn(text: string) {
  const lines = text.split("\n")
  const index = lines.findIndex((line) => line.startsWith("例"))
  return z.array(z.looseObject({ component: z.string() })).parse(JSON.parse(lines[index + 1] ?? ""))
}
