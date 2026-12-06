import { keys } from "remeda"
import { describe, expect, it } from "vitest"
import type { z } from "zod"

import { partCardOf } from "../../../src/server/report/core/prompt/part-card.ts"
import { BASIC_PART_SCHEMAS, BASIC_PARTS } from "../../../src/shared/report/a2ui-basic-part-list.ts"
import {
  a2uiReportComponentSchema,
  a2uiWrittenComponentSchema,
  buildReportCatalogDocument,
  FIGURE_COMPONENTS,
  LEAF_COMPONENT_KINDS,
  LEAF_COMPONENT_KIND_LIST,
  REPORT_COMPONENT_SCHEMAS,
} from "../../../src/shared/report/a2ui-report-catalog.ts"
import { namedWriterBlockSchema } from "../../../src/shared/report/report-block.ts"

// 書き手に渡す塊の kind と部品名の対応（塊を足したら、ここと実装の表の両方に足す）
const KIND_TO_COMPONENT = {
  text: "Paragraph",
  list: "ItemList",
  table: "Table",
  matrix: "Matrix",
  compare: "Compare",
  note: "Note",
  stats: "Stats",
  code: "Code",
  mermaid: "Mermaid",
  graph: "Graph",
  chart: "Chart",
  chartGrid: "ChartGrid",
  svg: "Svg",
  timeline: "Timeline",
  options: "Options",
  optionCompare: "OptionCompare",
  decisions: "Decisions",
  causeChain: "CauseChain",
  haltPoint: "HaltPoint",
  taskGraph: "TaskGraph",
  claims: "Claims",
  quote: "Quote",
  descriptionList: "DescriptionList",
  trace: "Trace",
  image: "Picture",
  shots: "Shots",
  samples: "Samples",
  plot: "Plot",
  markdown: "Markdown",
} as const

const BASIC_COMPONENTS = ["Row", "Column", "Card", "Tabs", "Divider", "ChoicePicker"]

const REMOVED_BASIC_COMPONENTS = ["Row", "Column", "Card", "Divider", "ChoicePicker"] as const

const REMOVED_BASIC_EXAMPLES = {
  Row: { id: "x", component: "Row", children: ["p"] },
  Column: { id: "x", component: "Column", children: ["p"] },
  Card: { id: "x", component: "Card", child: "p" },
  Divider: { id: "x", component: "Divider" },
  ChoicePicker: {
    id: "x",
    component: "ChoicePicker",
    options: [{ label: "a", value: "a" }],
    value: { path: "/view/t/filter" },
  },
} as const

type Document = ReturnType<typeof buildReportCatalogDocument>

/** 部品の JSON Schema を再帰で歩き、`component` の const を集める。 */
function collectComponentNames(document: { components: object }): readonly string[] {
  return Object.values(document.components).flatMap((schema) => constsOfComponent(schema))
}

function constsOfComponent(node: unknown): readonly string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => constsOfComponent(item))
  }
  if (typeof node === "object" && node !== null) {
    return Object.entries(node).flatMap(([key, value]) => {
      if (key === "component" && typeof value === "object" && value !== null && "const" in value) {
        return typeof value.const === "string" ? [value.const] : []
      }
      return constsOfComponent(value)
    })
  }
  return []
}

function collectRefs(node: unknown): readonly string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => collectRefs(item))
  }
  if (typeof node === "object" && node !== null) {
    return Object.entries(node).flatMap(([key, value]) =>
      key === "$ref" && typeof value === "string" ? [value] : collectRefs(value),
    )
  }
  return []
}

function findMissingComponents(
  document: { components: object },
  expected: readonly string[],
): readonly string[] {
  const present = new Set(collectComponentNames(document))
  return expected.filter((name) => !present.has(name))
}

function withoutComponent(document: Document, name: string): { components: object } {
  return {
    components: Object.fromEntries(
      Object.entries(document.components).filter(([key]) => key !== name),
    ),
  }
}

describe("A2UI のカタログ文書", () => {
  const document = buildReportCatalogDocument()
  const expected = [
    "Report",
    "Section",
    "Grid",
    ...Object.values(KIND_TO_COMPONENT),
    "ParameterSlider",
    "ParameterCheckBox",
    ...BASIC_COMPONENTS,
  ]

  it("書き手に渡す塊の全種類が部品の対応表にある", () => {
    expect(Object.keys(KIND_TO_COMPONENT).toSorted()).toEqual(
      [...LEAF_COMPONENT_KIND_LIST].toSorted(),
    )
  })

  it("根・節・格子・内容部品 29 種・つまみ 2 種・基本 6 部品の 40 部品が全部残る", () => {
    expect(expected).toHaveLength(40)
    expect(findMissingComponents(document, expected)).toEqual([])
  })

  it("部品を 1 つ落とした文書は、落とした部品を欠けとして拾う", () => {
    expect(findMissingComponents(withoutComponent(document, "Table"), expected)).toEqual(["Table"])
  })

  it("参照は文書の $defs か common_types.json だけを指す", () => {
    const refs = collectRefs(document.components)

    const dangling = refs.filter((ref) =>
      ref.startsWith("#/$defs/")
        ? !(ref.slice("#/$defs/".length) in document.$defs)
        : !ref.startsWith("common_types.json#/$defs/"),
    )

    expect(refs.length).toBeGreaterThan(0)
    expect(dangling).toEqual([])
  })

  it("内容部品は、元の部品ぜんたいに掛かる検査（refine・superRefine）を落とさない", () => {
    const sources = new Map(
      namedWriterBlockSchema.options.map((option) => [option.shape.kind.value, option]),
    )

    const parts = new Map(Object.entries(REPORT_COMPONENT_SCHEMAS))

    for (const [component, kind] of Object.entries(LEAF_COMPONENT_KINDS)) {
      expect(parts.get(component)?.def.checks?.length ?? 0, component).toBe(
        sources.get(kind)?.def.checks?.length ?? 0,
      )
    }
  })

  it("Plot は Q の列に文字があると落ち、数なら通る", () => {
    const plot = (values: readonly (string | number)[]) => ({
      id: "p",
      component: "Plot",
      question: "架空の工程のどれを縮めるか",
      data: [
        { name: "工程", type: "N", values: ["甲", "乙"] },
        { name: "分", type: "Q", values },
      ],
      relation: "rank",
    })

    expect(REPORT_COMPONENT_SCHEMAS.Plot.safeParse(plot(["多い", 3])).success).toBe(false)
    expect(REPORT_COMPONENT_SCHEMAS.Plot.safeParse(plot([5, 3])).success).toBe(true)
  })

  it("TaskGraph は依存の輪があると落ち、輪が無ければ通る", () => {
    const taskGraph = (edges: readonly (readonly [string, string])[]) => ({
      id: "g",
      component: "TaskGraph",
      title: "架空の登録",
      tasks: ["A-1", "A-2"],
      edges,
    })

    expect(
      REPORT_COMPONENT_SCHEMAS.TaskGraph.safeParse(
        taskGraph([
          ["A-1", "A-2"],
          ["A-2", "A-1"],
        ]),
      ).success,
    ).toBe(false)
    expect(REPORT_COMPONENT_SCHEMAS.TaskGraph.safeParse(taskGraph([["A-1", "A-2"]])).success).toBe(
      true,
    )
  })

  it("Table は sortable・filterable・filterColumn・emphasisColumn・行の best を任意で受け、数の欄は 0 以上の整数だけ", () => {
    const base = {
      id: "t",
      component: "Table",
      title: "件数",
      columns: ["名前", "数"],
      rows: [["a", "1"]],
    }
    const schema = REPORT_COMPONENT_SCHEMAS.Table
    const withBest = (best: number) => ({ ...base, rows: [{ cells: ["a", "1"], best }] })
    const accepted = [
      base,
      { ...base, sortable: true, filterable: true, filterColumn: 0, emphasisColumn: 0 },
      withBest(1),
    ]
    const rejected = [
      { ...base, filterColumn: -1 },
      { ...base, emphasisColumn: -1 },
      { ...base, emphasisColumn: 1.5 },
      withBest(-1),
      withBest(1.5),
    ]

    expect(accepted.map((part) => schema.safeParse(part).success)).toEqual([true, true, true])
    expect(rejected.map((part) => schema.safeParse(part).success)).toEqual(
      rejected.map(() => false),
    )
    expect(JSON.stringify(document.components.Table)).toContain("filterColumn")
    expect(JSON.stringify(document.components.Table)).toContain("emphasisColumn")
  })

  it("Matrix はセルの補足・emphasisColumn・footer を任意で受け、13字の補足と4行の footer は拒む", () => {
    const base = {
      id: "m",
      component: "Matrix",
      title: "対応",
      columns: ["甲", "乙"],
      rows: [{ name: "a", cells: ["ok", "na"] }],
    }
    const schema = REPORT_COMPONENT_SCHEMAS.Matrix
    const footerRow = { name: "月額", cells: ["0円", "500円"] }
    const noted = (note: string) => ({
      ...base,
      rows: [{ name: "a", cells: ["ok", { status: "warn", note }] }],
    })

    expect(schema.safeParse(base).success).toBe(true)
    expect(
      schema.safeParse({ ...noted("7日まで"), emphasisColumn: 1, footer: [footerRow] }).success,
    ).toBe(true)
    expect(schema.safeParse(noted("あ".repeat(13))).success).toBe(false)
    expect(
      schema.safeParse({ ...base, footer: Array.from({ length: 4 }, () => footerRow) }).success,
    ).toBe(false)
    expect(JSON.stringify(document.components.Matrix)).toContain("footer")
  })

  it("Chart は基準線と注記を任意で受け、目標を references で書くと説明する", () => {
    const base = {
      id: "c",
      component: "Chart",
      chartKind: "line",
      labels: ["前月", "今月"],
      series: [{ name: "稼働率", values: [99.95, 99.82] }],
    }
    const schema = REPORT_COMPONENT_SCHEMAS.Chart
    const annotation = { label: "稼働率", index: 1, text: "今月 99.82" }

    expect(schema.safeParse(base).success).toBe(true)
    expect(
      schema.safeParse({
        ...base,
        references: [{ value: 99.9, label: "目標 99.9" }],
        annotations: [annotation],
      }).success,
    ).toBe(true)
    expect(schema.safeParse({ ...base, annotations: [{ ...annotation, index: -1 }] }).success).toBe(
      false,
    )
    expect(
      schema.safeParse({ ...base, annotations: [{ ...annotation, index: 0.5 }] }).success,
    ).toBe(false)
    expect(partCardOf("Chart").text).toContain("目標を全部同じ値の2本目の series で書かず")
  })

  it("元の zod の説明が部品の props に運ばれる", () => {
    expect(JSON.stringify(document.components.Claims)).toContain("howToVerify")
  })

  it("内容部品は id と component を持ち、kind を持たない", () => {
    const leaf = JSON.stringify(document.components.Table)

    expect(leaf).toContain('"id"')
    expect(leaf).not.toContain('"kind"')
  })

  it("書き手に見せる表は文書の 40 部品から外した基本の 5 部品を除いた 35 部品を持つ", () => {
    expect(Object.keys(REPORT_COMPONENT_SCHEMAS).toSorted()).toEqual(
      expected.filter((name) => !Object.hasOwn(REMOVED_BASIC_EXAMPLES, name)).toSorted(),
    )
  })

  it.each(REMOVED_BASIC_COMPONENTS)("書き手の表に %s は無く、読み戻しの部品は受ける", (name) => {
    const part = REMOVED_BASIC_EXAMPLES[name]

    expect(a2uiWrittenComponentSchema.safeParse(part).success).toBe(true)
    expect(Object.hasOwn(REPORT_COMPONENT_SCHEMAS, name)).toBe(false)
    expect(a2uiReportComponentSchema.safeParse(part).success).toBe(true)
  })

  it("Trace は題と状態の 1 行で通り、items が空・status が語彙の外・title が無ければ拒み、supplement・output・fold・aside を受ける", () => {
    const trace = REPORT_COMPONENT_SCHEMAS.Trace
    const item = { title: "架空の手", status: "ok" }
    const parsed = (items: readonly object[], extra: object = {}) =>
      trace.safeParse({ id: "r", component: "Trace", items, ...extra }).success

    expect(parsed([item])).toBe(true)
    expect(parsed([])).toBe(false)
    expect(parsed([{ ...item, status: "warn" }])).toBe(false)
    expect(parsed([{ status: "ng" }])).toBe(false)
    expect(
      parsed([{ ...item, status: "notStarted", supplement: "架空.ts:1", output: "架空の出力" }], {
        fold: "",
        aside: "",
      }),
    ).toBe(true)
  })

  it("DescriptionList は 1 対で通り、items が空か term が無ければ拒み、fold・aside を受ける", () => {
    const list = REPORT_COMPONENT_SCHEMAS.DescriptionList
    const item = { term: "架空の名前", description: "架空の値" }

    expect(list.safeParse({ id: "d", component: "DescriptionList", items: [item] }).success).toBe(
      true,
    )
    expect(list.safeParse({ id: "d", component: "DescriptionList", items: [] }).success).toBe(false)
    expect(
      list.safeParse({ id: "d", component: "DescriptionList", items: [{ description: "値" }] })
        .success,
    ).toBe(false)
    expect(
      list.safeParse({
        id: "d",
        component: "DescriptionList",
        items: [item],
        fold: "",
        aside: "",
      }).success,
    ).toBe(true)
  })

  it("Quote は text だけで通り、text が無ければ拒み、source・fold・aside を受ける", () => {
    const quote = REPORT_COMPONENT_SCHEMAS.Quote

    expect(quote.safeParse({ id: "q", component: "Quote", text: "架空の一文" }).success).toBe(true)
    expect(quote.safeParse({ id: "q", component: "Quote" }).success).toBe(false)
    expect(
      quote.safeParse({
        id: "q",
        component: "Quote",
        text: "架空の一文",
        source: "架空の出典",
        fold: "",
        aside: "",
      }).success,
    ).toBe(true)
  })

  it("Divider は axis だけを受け、axis の不正な値は拒む", () => {
    const divider = BASIC_PART_SCHEMAS.Divider

    expect(divider.safeParse({ id: "d", component: "Divider" }).success).toBe(true)
    expect(divider.safeParse({ id: "d", component: "Divider", axis: "vertical" }).success).toBe(
      true,
    )
    expect(divider.safeParse({ id: "d", component: "Divider", axis: "diagonal" }).success).toBe(
      false,
    )
  })

  it("内容部品名は対応表の kind に写る", () => {
    expect(LEAF_COMPONENT_KINDS).toEqual(
      Object.fromEntries(
        Object.entries(KIND_TO_COMPONENT).map(([kind, component]) => [component, kind]),
      ),
    )
  })

  it("主役の欄に置ける内容部品は、図の部品 9 種と部品名で指す主役の部品", () => {
    expect(FIGURE_COMPONENTS.toSorted()).toEqual(
      [
        "Picture",
        "Mermaid",
        "Graph",
        "Svg",
        "Timeline",
        "Compare",
        "Chart",
        "Stats",
        "Plot",
        "OptionCompare",
        "Decisions",
        "Shots",
        "Samples",
        "CauseChain",
        "Claims",
        "HaltPoint",
        "TaskGraph",
      ].toSorted(),
    )
  })

  it.each(keys(BASIC_PART_SCHEMAS))(
    "基本の %s の受理の形は、公開物の写しと欄の名前・必須の欄が揃う",
    (name) => {
      const part = BASIC_PARTS[name].allOf[2]
      const schema = BASIC_PART_SCHEMAS[name]
      const required = Object.entries(schema.shape)
        .filter(([, field]) => !field.safeParse(undefined).success)
        .map(([key]) => key)

      expect(Object.keys(schema.shape).toSorted()).toEqual(
        [...Object.keys(part.properties), "id", "weight"].toSorted(),
      )
      expect(required.toSorted()).toEqual([...part.required, "id"].toSorted())
    },
  )

  it("Report の workPlanClosing は WORK_PLAN_CLOSINGS と一致する", async () => {
    const { WORK_PLAN_CLOSINGS } = await import("../../../src/shared/session/work-plan.ts")
    const report = JSON.stringify(document.components.Report)

    for (const closing of WORK_PLAN_CLOSINGS) {
      expect(report).toContain(`"${closing}"`)
    }
  })

  it("Report の nextSteps の項目は任意の reason を受け、省いても通る", () => {
    const nextSteps = [
      { name: "架空の直し", draft: "架空の隣も直して。", reason: "架空の同じ原因が残る。" },
      { name: "架空の撮影", draft: "架空の狭い幅でも撮って。" },
    ]
    const parsed = REPORT_COMPONENT_SCHEMAS.Report.safeParse({
      id: "root",
      component: "Report",
      children: ["s1"],
      nextSteps,
    })

    expect(parsed.data?.nextSteps).toEqual(nextSteps)
  })
})

describe("触れるレポートの部品", () => {
  const S = REPORT_COMPONENT_SCHEMAS
  const expr = (source: string) => ({ call: "expr", args: { source } })
  const format = (template: string) => ({ call: "format", args: { template } })
  const stat = (extra: object) => ({ value: "1", label: "架空", ...extra })
  const stats = (item: object) => ({
    id: "s",
    component: "Stats",
    items: [stat(item), stat({}), stat({})],
  })
  const chart = (extra: object) => ({
    id: "c",
    component: "Chart",
    chartKind: "bar",
    labels: ["a", "b"],
    series: [{ name: "n", values: [1, 2] }],
    ...extra,
  })
  const accepts = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success

  it("ParameterSlider は name・label・min・max・step・initial で通り、name の形と欠けは拒む", () => {
    const slider = {
      id: "w",
      component: "ParameterSlider",
      name: "limit",
      label: "上限",
      min: 0,
      max: 10,
      step: 1,
      initial: 5,
    }

    expect(accepts(S.ParameterSlider, slider)).toBe(true)
    expect(accepts(S.ParameterSlider, { ...slider, name: "1limit" })).toBe(false)
    expect(accepts(S.ParameterSlider, { ...slider, name: "a-b" })).toBe(false)
    expect(accepts(S.ParameterSlider, { ...slider, step: undefined })).toBe(false)
  })

  it("ParameterCheckBox は name・label・initial で通り、initial が真偽でなければ拒む", () => {
    const box = {
      id: "w",
      component: "ParameterCheckBox",
      name: "strict",
      label: "厳しく",
      initial: true,
    }

    expect(accepts(S.ParameterCheckBox, box)).toBe(true)
    expect(accepts(S.ParameterCheckBox, { ...box, initial: 1 })).toBe(false)
  })

  it("Report.defs は名前 → 式の文字列で、省いてよい", () => {
    const report = { id: "root", component: "Report", children: ["s1"] }

    expect(accepts(S.Report, report)).toBe(true)
    expect(accepts(S.Report, { ...report, defs: { total: "a + b" } })).toBe(true)
    expect(accepts(S.Report, { ...report, defs: { total: 1 } })).toBe(false)
  })

  it("Paragraph.text は expr・format を受け、call が別の関数なら拒む", () => {
    const paragraph = (text: unknown) => ({ id: "p", component: "Paragraph", text })

    expect(accepts(S.Paragraph, paragraph(expr("a")))).toBe(true)
    expect(accepts(S.Paragraph, paragraph(format("${a} 件")))).toBe(true)
    expect(accepts(S.Paragraph, paragraph({ call: "formatNumber", args: { source: "a" } }))).toBe(
      false,
    )
  })

  it("Stats は value・before・target だけ式を受け、label などはリテラルだけ", () => {
    expect(
      accepts(S.Stats, stats({ value: expr("a"), before: expr("b"), target: format("${c}") })),
    ).toBe(true)
    expect(accepts(S.Stats, stats({ label: expr("a") }))).toBe(false)
    expect(accepts(S.Stats, stats({ total: expr("a") }))).toBe(false)
    expect(accepts(S.Stats, stats({ targetGap: expr("a") }))).toBe(false)
  })

  it("Chart は title・labels・series[].values・emphasis だけ式を受け、ほかはリテラルだけ", () => {
    expect(
      accepts(
        S.Chart,
        chart({
          title: format("${a}"),
          labels: expr("b"),
          series: [{ name: "n", values: expr("c") }],
          emphasis: expr("d"),
        }),
      ),
    ).toBe(true)
    expect(accepts(S.Chart, chart({ horizontal: expr("a") }))).toBe(false)
    expect(accepts(S.Chart, chart({ series: [{ name: expr("a"), values: [1] }] }))).toBe(false)
    expect(accepts(S.Chart, chart({ annotations: expr("a") }))).toBe(false)
  })

  it("結べる props を持たない部品は式を受けない", () => {
    expect(accepts(S.Note, { id: "n", component: "Note", tone: "warn", text: expr("a") })).toBe(
      false,
    )
  })

  it("静的な一覧の形（a2uiReportComponentSchema）は式を受けず、つまみを持たない", () => {
    expect(
      accepts(a2uiReportComponentSchema, { id: "p", component: "Paragraph", text: expr("a") }),
    ).toBe(false)
    expect(
      accepts(a2uiReportComponentSchema, {
        id: "w",
        component: "ParameterCheckBox",
        name: "x",
        label: "x",
        initial: true,
      }),
    ).toBe(false)
    expect(
      accepts(a2uiReportComponentSchema, { id: "p", component: "Paragraph", text: "架空" }),
    ).toBe(true)
  })

  it("式の値の形は 1 か所の定義を参照する", () => {
    const refs =
      JSON.stringify(buildReportCatalogDocument().components).split("ExpressionValue").length - 1

    expect(refs).toBeGreaterThan(5)
    expect(JSON.stringify(buildReportCatalogDocument().components)).not.toContain('"template"')
  })
})
