import { keys } from "remeda"
import { describe, expect, expectTypeOf, it } from "vitest"
import type { z } from "zod"

import { partCardOf } from "../../../src/server/report/core/prompt/part-card.ts"
import { BASIC_PART_SCHEMAS, BASIC_PARTS } from "../../../src/shared/report/a2ui-basic-part-list.ts"
import {
  a2uiReportComponentSchema,
  type a2uiWrittenComponentSchema,
  buildReportCatalogDocument,
  FIGURE_COMPONENTS,
  LEAF_COMPONENT_KINDS,
  REPORT_COMPONENT_SCHEMAS,
} from "../../../src/shared/report/a2ui-report-catalog.ts"
import { namedWriterBlockSchema } from "../../../src/shared/report/report-block.ts"

const BASIC_COMPONENTS = ["Row", "Column", "Card", "Tabs", "Divider", "ChoicePicker"]

type RemovedBasicComponent = "Row" | "Column" | "Card" | "Divider" | "ChoicePicker"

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

describe("A2UI のカタログ文書", () => {
  const document = buildReportCatalogDocument()
  const expected = [
    "Report",
    "Section",
    "Slide",
    "Grid",
    ...Object.keys(LEAF_COMPONENT_KINDS),
    "ParameterSlider",
    "ParameterCheckBox",
    ...BASIC_COMPONENTS,
  ]

  it("実装が持つ部品の名前が文書に全部残る", () => {
    expect(findMissingComponents(document, expected)).toEqual([])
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

  it("HaltPoint は stopped が 2 つの段階の並びで落ち、正しい並びなら通る", () => {
    const haltPoint = (states: readonly string[]) => ({
      id: "h",
      component: "HaltPoint",
      stoppedAt: "架空の 2 段階目",
      cause: "架空の原因",
      evidence: "架空の根拠",
      kept: [],
      reverted: [],
      needs: "架空の再開の条件",
      steps: states.map((state, index) => ({ name: `架空の段階 ${String(index + 1)}`, state })),
    })

    expect(
      REPORT_COMPONENT_SCHEMAS.HaltPoint.safeParse(haltPoint(["done", "stopped", "stopped"]))
        .success,
    ).toBe(false)
    expect(
      REPORT_COMPONENT_SCHEMAS.HaltPoint.safeParse(haltPoint(["done", "stopped", "todo"])).success,
    ).toBe(true)
  })

  describe("Procedure", () => {
    type Step = Readonly<Record<string, unknown>>
    const step = (title: string, rest: Step = {}): Step => ({ title, ...rest })
    const accepts = (steps: readonly Step[]) =>
      REPORT_COMPONENT_SCHEMAS.Procedure.safeParse({ id: "p", component: "Procedure", steps })
        .success
    const failure = (rest: Step = {}): Step => ({
      symptom: "架空の症状",
      remedy: "架空の対処",
      ...rest,
    })
    const stepsOf = (count: number) =>
      Array.from({ length: count }, (_, index) => step(`架空の手順${String(index + 1)}`))

    it.each([
      [1, false],
      [2, true],
      [12, true],
      [13, false],
    ] as const)("手順が %s 件なら受理は %s", (count, accepted) => {
      expect(accepts(stepsOf(count))).toBe(accepted)
    })

    it.each([
      [3, true],
      [4, false],
    ] as const)("対処が %s 件なら受理は %s", (count, accepted) => {
      const failures = Array.from({ length: count }, () => failure())

      expect(accepts([step("甲", { failures }), step("乙")])).toBe(accepted)
    })

    it.each([
      ["title", [step(" "), step("乙")]],
      ["symptom", [step("甲", { failures: [failure({ symptom: " " })] }), step("乙")]],
      ["remedy", [step("甲", { failures: [failure({ remedy: " " })] }), step("乙")]],
      ["backTo", [step("甲"), step("乙", { failures: [failure({ backTo: " " })] })]],
      ["全角空白の backTo", [step("甲"), step("乙", { failures: [failure({ backTo: "　" })] })]],
    ] as const)("%s が空白だけなら落ちる", (_, steps) => {
      expect(accepts(steps)).toBe(false)
    })

    it.each([
      ["ヒアドキュメント", "cat <<EOF > akari.conf\nport = 1\nEOF", false],
      ["引用符つきのヒアドキュメント", "cat <<-'EOF'\nakari\nEOF", false],
      ["`#` で始まる行", "# apt install akari", false],
      ["for 文の中の `#` の行", "for f in *; do\n  # 架空の注釈\n  echo $f\ndone", false],
      ["行の後ろの注釈", "echo a # 注釈", true],
      ["ヒアストリング", 'cat <<< "$x"', true],
      ["URL の `#`", "curl https://example.com/#top", true],
    ] as const)("command が%sなら受理は %s", (_, command, accepted) => {
      expect(accepts([step("甲", { command }), step("乙")])).toBe(accepted)
      expect(accepts([step("甲", { failures: [failure({ command })] }), step("乙")])).toBe(accepted)
    })

    // 欄を省いて検証した値は、描く側がもう一度同じ schema に通す。
    it("省ける欄を省いた対処は、検証した値をもう一度検証しても受理する", () => {
      const parsed = REPORT_COMPONENT_SCHEMAS.Procedure.parse({
        id: "p",
        component: "Procedure",
        steps: [step("甲", { failures: [failure()] }), step("乙")],
      })

      expect(REPORT_COMPONENT_SCHEMAS.Procedure.safeParse(parsed).success).toBe(true)
    })

    it.each([
      ["前の手順の題", ["甲", "乙"], "甲", true],
      ["自分の題", ["甲", "乙"], "乙", false],
      ["無い題", ["甲", "乙"], "丙", false],
      ["2つある題", ["甲", "甲", "乙"], "甲", false],
    ] as const)("backTo が%sなら受理は %s", (_, titles, backTo, accepted) => {
      const steps = titles.map((title, index) =>
        step(title, index === titles.length - 1 ? { failures: [failure({ backTo })] } : {}),
      )

      expect(accepts(steps)).toBe(accepted)
    })

    it("backTo が後ろの手順の題なら落ちる", () => {
      expect(accepts([step("甲", { failures: [failure({ backTo: "乙" })] }), step("乙")])).toBe(
        false,
      )
    })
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
    expect(partCardOf("Chart", "sections").text).toContain(
      "目標を全部同じ値の2本目の series で書かず",
    )
  })

  it("元の zod の説明が部品の props に運ばれる", () => {
    expect(JSON.stringify(document.components.Claims)).toContain("howToVerify")
  })

  it("内容部品は id と component を持ち、kind を持たない", () => {
    const leaf = JSON.stringify(document.components.Table)

    expect(leaf).toContain('"id"')
    expect(leaf).not.toContain('"kind"')
  })

  it("書き手に見せる表は、文書の部品から外した基本の部品と Slide を除いた部品を持つ", () => {
    expectTypeOf<keyof typeof REPORT_COMPONENT_SCHEMAS>().toEqualTypeOf<
      Exclude<keyof Document["components"], RemovedBasicComponent | "Slide">
    >()
  })

  it("静的な一覧の Slide は見出しだけで通り、見出しが無ければ拒む", () => {
    const slide = { id: "sl1", component: "Slide", heading: "架空の結論の1文" }

    expect(a2uiReportComponentSchema.safeParse(slide).success).toBe(true)
    expect(
      a2uiReportComponentSchema.safeParse({ ...slide, visual: "t1", text: "p1", details: ["c1"] })
        .success,
    ).toBe(true)
    expect(a2uiReportComponentSchema.safeParse({ id: "sl1", component: "Slide" }).success).toBe(
      false,
    )
  })

  it("書き手の表に外した基本の部品は無く、読み戻しの部品は受ける", () => {
    expectTypeOf<
      Extract<keyof typeof REPORT_COMPONENT_SCHEMAS, RemovedBasicComponent>
    >().toEqualTypeOf<never>()
    expectTypeOf<RemovedBasicComponent>().toExtend<
      z.input<typeof a2uiWrittenComponentSchema>["component"]
    >()
    expectTypeOf<RemovedBasicComponent>().toExtend<
      z.input<typeof a2uiReportComponentSchema>["component"]
    >()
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

  it("Tabs の title は字だけを受け、{path} の形は書き手の入力でも読み戻しでも拒む", () => {
    const tabs = (title: unknown) => ({
      id: "t",
      component: "Tabs",
      tabs: [{ title, child: "p" }],
    })
    const path = tabs({ path: "架空/path.ts" })

    expect(REPORT_COMPONENT_SCHEMAS.Tabs.safeParse(tabs("架空の題")).success).toBe(true)
    expect(REPORT_COMPONENT_SCHEMAS.Tabs.safeParse(path).success).toBe(false)
    expect(a2uiReportComponentSchema.safeParse(path).success).toBe(false)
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

  it("主役の欄に置ける内容部品は、図の部品と部品名で指す主役の部品", () => {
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
        "Procedure",
        "TaskGraph",
        "ReviewFindings",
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
