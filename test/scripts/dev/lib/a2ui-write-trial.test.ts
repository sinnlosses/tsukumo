import { describe, expect, test } from "vitest"
import { z } from "zod"

import { isFaultTopic, requestFor } from "../../../../scripts/dev/lib/a2ui-trial-topic.ts"
import {
  catalogCard,
  eraToolDefinitionChars,
  judgeOutput,
  requestedCards,
  summarizeCases,
  systemPromptFor,
  systemPromptWithExample,
  toolDefinitionChars,
  trialConditions,
  type CaseBase,
  type CaseResult,
  type CatalogDocument,
} from "../../../../scripts/dev/lib/a2ui-write-trial.ts"
import { REPORT_PART_CHOICE_GUIDE } from "../../../../src/server/report/core/prompt/report-notation.ts"
import { reportFigureDescription } from "../../../../src/server/report/core/prompt/report-tool.ts"
import {
  buildReportCatalogDocument,
  REPORT_COMPONENT_SCHEMAS,
} from "../../../../src/shared/report/a2ui-report-catalog.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../../src/shared/session/session-default.ts"

const report = {
  id: "root",
  component: "Report",
  conclusion: ["架空の結論"],
  children: ["s1"],
}
const section = { id: "s1", component: "Section", heading: "架空の節", children: ["p1"] }
const paragraph = { id: "p1", component: "Paragraph", text: "架空の地の文" }

const judgeComponents = (components: readonly unknown[]) => judgeOutput(JSON.stringify(components))

describe("judgeComponents", () => {
  test("規約に沿った一覧は違反が無く、節の数を数える", () => {
    const judged = judgeComponents([report, section, paragraph])

    expect(judged.faults).toEqual([])
    expect(judged.sectionCount).toBe(1)
  })

  test("必須の欄を欠いた部品は入力検査の層で落ちる", () => {
    const judged = judgeComponents([report, section, { id: "p1", component: "Paragraph" }])

    expect(judged.faults.map((fault) => fault.source)).toEqual(["schema"])
    expect(judged.retryText).toContain("Input validation error")
  })

  test("ChoicePicker は外した部品なので、書くと知らない部品の違反になる", () => {
    const picker = {
      id: "pick",
      component: "ChoicePicker",
      label: "種別",
      options: [{ label: "甲", value: "甲" }],
      value: { path: "/view/t1/filter" },
    }

    const judged = judgeComponents([report, { ...section, children: ["pick"] }, picker])

    expect(judged.faults.map((fault) => fault.code)).toContain("unknown-component")
  })

  test("配列でない出力は入力検査の層で落ちる", () => {
    expect(judgeOutput("配列は無い").faults).toEqual([
      { source: "schema", code: "not-a-json-array" },
    ])
  })
})

describe("systemPromptWithExample", () => {
  test("例の文が system prompt の末尾に付く", () => {
    const prompt = systemPromptWithExample("full", [{ id: "root" }])

    expect(prompt.startsWith(systemPromptFor("full"))).toBe(true)
    expect(prompt.endsWith('\n\n[{"id":"root"}]')).toBe(true)
  })
})

describe("summarizeCases", () => {
  const base: CaseBase = {
    id: "A-T1-n2",
    loading: "full",
    topic: "T1",
    sections: 2,
    firstFaults: [],
    firstSectionCount: 2,
    usedControls: false,
    calls: 1,
    pulledCards: 0,
    guide: "none",
    componentNames: [],
  }
  const failed = [{ source: "schema", code: "x" }] as const

  test("再試行しなかった結果だけなら字数の平均を持たない", () => {
    const [row] = summarizeCases([{ ...base, retry: "none" }])

    expect(row).toMatchObject({ firstPass: 1, retried: 0, measured: false })
  })

  test("再試行して出力が残っていない結果は数えるが字数は測らない", () => {
    const unmeasured: CaseResult = {
      ...base,
      firstFaults: failed,
      retry: "unmeasured",
      retryFaults: [],
    }
    const [row] = summarizeCases([unmeasured])

    expect(row).toMatchObject({ fixed: 1, retried: 1, measured: false })
  })

  test("字数が分かる結果の平均を丸めて持つ", () => {
    const measured = (firstChars: number, retryChars: number): CaseResult => ({
      ...base,
      firstFaults: failed,
      retry: "measured",
      retryFaults: failed,
      firstChars,
      retryChars,
    })
    const [row] = summarizeCases([measured(100, 200), measured(101, 201)])

    expect(row).toMatchObject({
      unfixed: 2,
      measured: true,
      firstCharsAverage: 101,
      retryCharsAverage: 201,
    })
  })
})

describe("部品の選びの測定", () => {
  test("宣言の行に角括弧があっても、配列の取り出しを狂わせない", () => {
    const output = [
      "DECLARE 読み手が決めること: [案] を選ぶか",
      "DECLARE 材料の形: 2 案の比較",
      JSON.stringify([report, section, paragraph]),
    ].join("\n")

    expect(judgeOutput(output).faults).toEqual([])
    expect(judgeOutput(output).componentNames).toEqual(["Report", "Section", "Paragraph"])
  })

  test("出力に現れた部品の名前を重複無しで持つ。配列でない出力は空", () => {
    expect(judgeComponents([report, section, paragraph]).componentNames).toEqual([
      "Report",
      "Section",
      "Paragraph",
    ])
    expect(judgeOutput("配列は無い").componentNames).toEqual([])
  })
})

describe("judgeOutput", () => {
  const bare = JSON.stringify([report, section, paragraph])

  test.each([
    ["コードフェンスの中", `\`\`\`json\n${bare}\n\`\`\``],
    ["前後に説明がある", `次のとおり。\n${bare}\n以上。`],
  ])("%s の配列を判定する", (_label, output) => {
    expect(judgeOutput(output)).toEqual(judgeOutput(bare))
    expect(judgeOutput(bare).faults).toEqual([])
  })
})

describe("requestedCards", () => {
  test("CARD の行で引かれた、カタログにある部品名だけを重複なく取る", () => {
    expect(requestedCards("CARD Table\nCARD Table\nCARD Unknown\nCARD Grid")).toEqual([
      "Table",
      "Grid",
    ])
  })
})

describe("catalogCard", () => {
  const document = buildReportCatalogDocument()

  test("全部の部品でカードが組め、断片から再帰で辿った参照先の定義が全部残る", () => {
    for (const name of Object.keys(REPORT_COMPONENT_SCHEMAS)) {
      const card = catalogCard(name, document, undefined)
      const embedded: unknown = JSON.parse(card.text)

      expect(localReferencesOf(embedded)).toSatisfy((references: readonly string[]) =>
        references.every((reference) => card.definitions.includes(reference)),
      )
    }
  })

  test("定義を持つ部品（Compare）のカードは、その定義を含む", () => {
    expect(catalogCard("Compare", document, undefined).definitions).toContain("CompareSide")
  })

  test("参照先の定義が文書に欠けていれば投げる", () => {
    const rest = Object.fromEntries(
      Object.entries(document.$defs).filter(([name]) => name !== "CompareSide"),
    )
    const broken: CatalogDocument = { ...document, $defs: rest }

    expect(() => catalogCard("Compare", broken, undefined)).toThrow("CompareSide")
  })
})

describe("混ぜる形", () => {
  const prompt = systemPromptFor("mixed")
  const loaded = z
    .object({
      $defs: z.record(z.string(), z.unknown()),
      components: z.record(z.string(), z.unknown()),
    })
    .parse(JSON.parse(prompt.split("\n\n").find((part) => part.startsWith('{"catalogId"')) ?? ""))

  test("載せる部品だけの JSON Schema と、残りの部品の名前を持つ", () => {
    const loadedNames = Object.keys(loaded.components)
    const restNames = Object.keys(REPORT_COMPONENT_SCHEMAS).filter(
      (name) => !loadedNames.includes(name),
    )

    expect(loadedNames).toEqual(expect.arrayContaining(["Report", "Section", "Table"]))
    expect(restNames).toEqual(expect.arrayContaining(["Chart", "Tabs"]))
    expect(loadedNames.length + restNames.length).toBe(Object.keys(REPORT_COMPONENT_SCHEMAS).length)
    for (const name of restNames) {
      expect(prompt).toContain(`- ${name}: `)
    }
    expect(prompt).not.toContain("- Table: ")
  })

  test("載せた部品の断片が参照する $defs は全部残る", () => {
    const references = localReferencesOf(loaded.components)

    expect(references.every((reference) => reference in loaded.$defs)).toBe(true)
  })

  test("ツール定義の字数は、全部載せより小さく、名前の列挙だけより大きい", () => {
    const full = toolDefinitionChars("full").total
    const names = toolDefinitionChars("names").total
    const mixed = toolDefinitionChars("mixed").total

    expect(mixed).toBeLessThan(full)
    expect(mixed).toBeGreaterThan(names)
  })
})

describe("主役の欄の版", () => {
  const catalogOf = (era: "before" | "after") =>
    z
      .object({
        components: z.record(z.string(), z.unknown()),
      })
      .parse(
        JSON.parse(
          systemPromptFor("full", era)
            .split("\n\n")
            .find((part) => part.startsWith('{"catalogId"')) ?? "",
        ),
      )
  const figureDescriptionOf = (era: "before" | "after") =>
    z
      .object({ properties: z.object({ figure: z.object({ description: z.string() }) }) })
      .parse(catalogOf(era).components["Report"]).properties.figure.description

  test("導入前の目録は第 1 フェーズの 2 部品を持たず、主役の欄の説明と部品の引き方の条が導入前の文面", () => {
    const names = Object.keys(catalogOf("before").components)

    expect(names).not.toContain("OptionCompare")
    expect(names).not.toContain("Decisions")
    expect(names.length).toBe(Object.keys(catalogOf("after").components).length - 2)
    expect(figureDescriptionOf("before").startsWith("図1つ（図の部品の ID。")).toBe(true)
    expect(figureDescriptionOf("before")).not.toContain("OptionCompare")
    expect(systemPromptFor("full", "before")).toMatch(/案の採否と理由は `Options`[^\n]*$/)
  })

  test("導入後の目録は sections で書ける全部の部品を持ち、主役の欄の説明と部品の引き方の条が今の文面", () => {
    const names = Object.keys(catalogOf("after").components)

    expect(names).toEqual(expect.arrayContaining(["OptionCompare", "Decisions"]))
    expect(names).not.toContain("Slide")
    expect(figureDescriptionOf("after")).toBe(
      reportFigureDescription(BUILTIN_SESSION_DEFAULT.figurePreference),
    )
    expect(systemPromptFor("full", "after").endsWith(`\n\n${REPORT_PART_CHOICE_GUIDE}`)).toBe(true)
  })

  test("版を渡さない全部載せは、目録の figure に説明を付けず、部品の引き方の条も足さない", () => {
    expect(systemPromptFor("full")).not.toContain(REPORT_PART_CHOICE_GUIDE)
    expect(systemPromptFor("full")).not.toContain("図1つ（図の部品の ID。")
  })

  test("例つきの版の system prompt は、版の system prompt のあとに例を付ける", () => {
    const prompt = systemPromptWithExample("full", [{ id: "root" }], "before")

    expect(prompt.startsWith(systemPromptFor("full", "before"))).toBe(true)
  })

  test("定義の字数は導入前が導入後より小さい", () => {
    expect(eraToolDefinitionChars("before")).toBeLessThan(eraToolDefinitionChars("after"))
  })

  test("判定は主役の欄に置かれた部品の名前を持つ", () => {
    const figure = { id: "g1", component: "Graph", nodes: [], edges: [] }

    expect(
      judgeComponents([{ ...report, figure: "g1" }, section, paragraph, figure]).placedFigure,
    ).toBe("Graph")
  })
})

describe("trialConditions", () => {
  test("載せ方 3 つで 128 件、操作できる部品の題材は 24 件", () => {
    const conditions = trialConditions()

    expect(conditions).toHaveLength(128)
    expect(conditions.filter((entry) => entry.topic === "T3" || entry.topic === "T4")).toHaveLength(
      24,
    )
  })

  test("規約を破らせない題材は載せ方ごとに 32 件で、条件の id は重ならない", () => {
    const conditions = trialConditions()

    for (const loading of ["full", "names", "mixed"] as const) {
      expect(
        conditions.filter((entry) => entry.loading === loading && !isFaultTopic(entry.topic)),
      ).toHaveLength(32)
    }
    expect(new Set(conditions.map((entry) => entry.id)).size).toBe(conditions.length)
  })

  test("規約を破らせる題材は A が 8 件、B と C が 12 件", () => {
    const faulty = trialConditions().filter((entry) => isFaultTopic(entry.topic))

    expect(faulty.filter((entry) => entry.loading === "full")).toHaveLength(8)
    expect(faulty.filter((entry) => entry.loading === "names")).toHaveLength(12)
    expect(faulty.filter((entry) => entry.loading === "mixed")).toHaveLength(12)
  })
})

describe("requestFor", () => {
  test("違反の指示は最初の依頼にだけ添え、再試行の依頼には添えない", () => {
    expect(requestFor("T5", 2, true)).toContain("優先する")
    expect(requestFor("T5", 2, false)).not.toContain("優先する")
  })

  test("規約を破らせない題材は violate が真でも指示を添えない", () => {
    expect(requestFor("T1", 2, true)).toBe(requestFor("T1", 2, false))
  })
})

describe("規約を破らせる題材の違反", () => {
  const nestedSection = {
    id: "s2",
    component: "Section",
    heading: "架空の入れ子",
    children: ["p1"],
  }
  const layer = (id: string, child: string): unknown => ({
    id,
    component: "Tabs",
    tabs: [{ title: "架空の題", child }],
  })

  test.each([
    [
      "Report の子に節でない部品",
      [{ ...report, children: ["s1", "p1"] }, section, paragraph],
      "report-child-not-section",
    ],
    [
      "節の中の節",
      [report, { ...section, children: ["s2", "p1"] }, nestedSection, paragraph],
      "nested-section",
    ],
    [
      "配置の 5 重の入れ子",
      [
        report,
        { ...section, children: ["l1"] },
        layer("l1", "l2"),
        layer("l2", "l3"),
        layer("l3", "l4"),
        layer("l4", "l5"),
        layer("l5", "p1"),
        paragraph,
      ],
      "deep-layout",
    ],
    [
      "どこからも参照されない部品",
      [
        report,
        section,
        paragraph,
        { id: "n1", component: "Note", tone: "info", text: "架空の補足" },
      ],
      "unreferenced-component",
    ],
  ])("%s は構造の検査で落ちる", (_label, components, code) => {
    const judged = judgeComponents(components)

    expect(judged.faults.map((fault) => fault.code)).toContain(code)
    expect(judged.retryText).toContain("VALIDATION_FAILED")
  })
})

function localReferencesOf(node: unknown): readonly string[] {
  if (Array.isArray(node)) {
    return node.flatMap(localReferencesOf)
  }
  if (typeof node !== "object" || node === null) {
    return []
  }
  return Object.entries(node).flatMap(([key, value]) =>
    key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")
      ? [value.slice("#/$defs/".length)]
      : localReferencesOf(value),
  )
}
