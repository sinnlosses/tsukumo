// `report` の `a2ui` の変種を AI に書かせる測定の、条件・依頼の文・判定・集計。
// 外のプロセスを起こさない純粋な部分だけを持つ。

import { isPlainObject, sumBy, unique } from "remeda"
import { z } from "zod"

import { REPORT_TOOL_NAME } from "../../../src/server/core/tsukumo-tool-name.ts"
import { PART_CARD_TOOL_DESCRIPTION } from "../../../src/server/report/core/prompt/part-card.ts"
import { REPORT_A2UI_COMPONENTS_DESCRIPTION } from "../../../src/server/report/core/prompt/report-tool.ts"
import { a2uiValidationFailedText } from "../../../src/server/report/core/rules/report-violation.ts"
import { a2uiStructureFaults } from "../../../src/server/report/core/rules/structure.ts"
import {
  a2uiReportComponentSchema,
  buildReportCatalogDocument,
  REPORT_COMPONENT_SCHEMAS,
} from "../../../src/shared/report/a2ui-report-catalog.ts"
import {
  CATALOG_ERAS,
  placedFigureOf,
  stripDeclaration,
  usedComponentNames,
  type CatalogEra,
  type Guide,
} from "./a2ui-choice-trial.ts"
import { A2UI_STRUCTURE_RULES } from "./a2ui-structure-rule.ts"
import {
  CONTROL_TOPICS,
  FAULT_TOPICS,
  isControlTopic,
  isFaultTopic,
  PLAIN_TOPICS,
  type TopicId,
} from "./a2ui-trial-topic.ts"

export type Loading = "full" | "names" | "mixed"

/**
 * 混ぜる形で JSON Schema を載せる部品。
 * 構造の 2 つ（Report・Section）と、~/.tsukumo/report-usage/ の記録で本文の部品として使われた回数の上位。
 */
const MIXED_FULL_COMPONENTS = [
  "Report",
  "Section",
  "Paragraph",
  "Table",
  "ItemList",
  "Graph",
  "Claims",
  "Markdown",
  "Note",
  "Options",
] as const satisfies readonly (keyof typeof REPORT_COMPONENT_SCHEMAS)[]

export type TrialCondition = {
  readonly id: string
  readonly loading: Loading
  readonly topic: TopicId
  readonly sections: number
  readonly withExample: boolean
  readonly guide: Guide
  readonly era?: CatalogEra
}

/** 判定で落ちた理由 1 つ。`source` は SDK の入力検査に当たる層（schema）か構造の検査（structure）。 */
export type Fault = { readonly source: "schema" | "structure"; readonly code: string }

export type Judgement = {
  readonly faults: readonly Fault[]
  readonly retryText: string
  readonly sectionCount: number
  readonly usedControls: boolean
  readonly componentNames: readonly string[]
  readonly placedFigure?: string
}

export type CaseBase = {
  readonly id: string
  readonly loading: Loading
  readonly topic: TopicId
  readonly sections: number
  readonly firstFaults: readonly Fault[]
  readonly firstSectionCount: number
  readonly usedControls: boolean
  readonly calls: number
  // 最初の書き出しの前に引いた文法カードの数（`full` は引かないので 0）
  readonly pulledCards: number
  readonly guide: Guide
  readonly componentNames: readonly string[]
  readonly era?: CatalogEra
  readonly placedFigure?: string
}

// 再試行しなかった結果（none）、再試行して出力が残っていない結果（unmeasured）、字数まで分かる結果（measured）
export type MeasuredCaseResult = CaseBase & {
  readonly retry: "measured"
  readonly retryFaults: readonly Fault[]
  readonly firstChars: number
  readonly retryChars: number
}

export type CaseResult =
  | (CaseBase & { readonly retry: "none" })
  | (CaseBase & { readonly retry: "unmeasured"; readonly retryFaults: readonly Fault[] })
  | MeasuredCaseResult

type Outcome = "first-pass" | "fixed" | "unfixed"

const COMPONENT_PURPOSES = {
  Report: "根。結論・検証結果・締めのセリフなど報告全体の欄を持つ。id は root",
  Section: "節。見出しと、内容部品か配置の部品の id の並び",
  Paragraph: "地の文",
  ItemList: "箇条書き",
  Table: "表。並べ替え・絞り込みの欄を持てる",
  Matrix: "行と列の対応表",
  Compare: "案の比較と前後の対",
  Note: "注記の枠",
  Stats: "数のカード",
  Code: "コードの断片",
  Mermaid: "sequenceDiagram か stateDiagram-v2 の図",
  Graph: "矢印でつないだ図",
  Chart: "棒などの図",
  ChartGrid: "目盛りを揃えた小さな図の格子",
  Svg: "図形の図",
  Timeline: "時間の流れ",
  Options: "候補の並び",
  OptionCompare: "案を列・観点を行に並べ、推奨か採否の印を付ける比較",
  Decisions: "論点ごとの決定・理由・決定者の一覧",
  CauseChain: "症状から根本の原因までの連鎖を段ごとの根拠と確度で並べる",
  ReviewFindings:
    "コードレビューの指摘を重さ・場所・内容・再現・扱いで並べ、見送りを理由つきで添える",
  HaltPoint: "途中で止めた位置・原因と根拠・残したものと戻したもの・再開の条件",
  TaskGraph: "登録したタスクの ID と依存の対（題と状態は描く側が保存先から引く）",
  Claims: "確度つきの主張の並び",
  Quote: "引用の文と出典の1行",
  DescriptionList: "名前と値の対の並び",
  Trace: "手順と成否",
  Picture: "手元の画像",
  Shots: "撮って確かめた場面を名前・幅・結果つきで並べる一覧",
  Samples: "同じ対象を繰り返し測った値を中央値と目標の線つきで並べる軸",
  Plot: "散布図などの統計の図",
  Markdown: "Markdown の本文",
  Grid: "同格の子を器の幅で段に折り返して並べる配置",
  Tabs: "子を切り替えて見せる配置",
  ParameterSlider: "読み手が振る数のつまみ。式から name で読む",
  ParameterCheckBox: "読み手が切り替える真偽のつまみ。式から name で読む",
} as const satisfies Record<keyof typeof REPORT_COMPONENT_SCHEMAS, string>

/** 試し書きは `sections` の規約で書かせて `sections` の検査に掛けるので、目録から `Slide` を除く。 */
const SECTIONS_CATALOG_DOCUMENT = narrowedCatalogDocument(
  buildReportCatalogDocument(),
  (name) => name !== "Slide",
)

export function trialConditions(): readonly TrialCondition[] {
  const loadings: readonly Loading[] = ["full", "names", "mixed"]
  return loadings.flatMap((loading) => [
    ...PLAIN_TOPICS.flatMap((topic) =>
      [2, 3, 4].flatMap((sections) =>
        [false, true].flatMap((withExample) =>
          [1, 2].map((repeat) => condition(loading, topic, sections, withExample, repeat)),
        ),
      ),
    ),
    ...CONTROL_TOPICS.flatMap((topic) =>
      [2, 3].flatMap((sections) =>
        [1, 2].map((repeat) => condition(loading, topic, sections, true, repeat)),
      ),
    ),
    ...FAULT_TOPICS.flatMap((topic) =>
      (loading === "full" ? [2, 3] : [2, 3, 4]).map((sections) =>
        condition(loading, topic, sections, true, 1),
      ),
    ),
  ])
}

/**
 * 書き手に渡す system prompt。`names` は部品名の一覧だけで、型は `CARD <部品名>` で引かせる。
 * `era` は全部載せの目録を版の目録に替え、末尾に版の部品の引き方の条を足す（版の条件は全部載せだけ）。
 */
export function systemPromptFor(loading: Loading, era?: CatalogEra): string {
  const rules = [
    "あなたは報告を A2UI の部品の平らな一覧で出力する。出力は JSON の配列 1 つだけにする（説明文・コードフェンスは付けない）。",
    `配列は ${REPORT_TOOL_NAME} ツールの components 引数にそのまま渡される。${REPORT_A2UI_COMPONENTS_DESCRIPTION}`,
    A2UI_STRUCTURE_RULES,
  ]
  const catalog =
    loading === "full"
      ? [
          "使える部品は次のカタログに定義されたものだけ。",
          JSON.stringify(era === undefined ? SECTIONS_CATALOG_DOCUMENT : eraCatalogDocument(era)),
        ]
      : loading === "mixed"
        ? [
            "使える部品は、次のカタログに定義された部品と、そのあとに名前だけを挙げた部品。名前だけの部品を使うときは、先に `CARD <部品名>` だけを 1 行ずつ出力する（そのときは JSON の配列を出さない）。引いた型と例が届いたら、そのあと JSON の配列を出力する。",
            JSON.stringify(narrowedCatalogDocument(SECTIONS_CATALOG_DOCUMENT, isMixedFull)),
            "名前だけの部品:",
            namesListText(restComponentNames()),
          ]
        : [
            "使える部品の名前は次のとおり。型が要る部品は、先に `CARD <部品名>` だけを 1 行ずつ出力する（そのときは JSON の配列を出さない）。引いた型と例が届いたら、そのあと JSON の配列を出力する。",
            namesListText(Object.keys(COMPONENT_PURPOSES)),
          ]
  const guide = era === undefined ? [] : [CATALOG_ERAS[era].choiceGuide]
  return [...rules, ...catalog, ...guide].join("\n\n")
}

export function systemPromptWithExample(
  loading: Loading,
  example: readonly unknown[],
  era?: CatalogEra,
): string {
  return [
    systemPromptFor(loading, era),
    "出力の例（節の数と中身は依頼に合わせて変える）:",
    JSON.stringify(example),
  ].join("\n\n")
}

/** 書き手の返答から、`CARD <部品名>` の行で引かれた部品名を取る。 */
export function requestedCards(reply: string): readonly string[] {
  const names = reply
    .split("\n")
    .flatMap((line) => {
      const matched = /^CARD\s+([A-Za-z]+)\s*$/.exec(line.trim())
      return matched?.[1] === undefined ? [] : [matched[1]]
    })
    .filter((name) => name in REPORT_COMPONENT_SCHEMAS)
  return unique(names)
}

/**
 * 部品 1 つの文法カード（`report_part_card` の代役）。JSON Schema の断片と、断片が参照する `$defs`、例。
 * 断片から再帰で辿った `#/$defs/` の参照先が `$defs` に無ければ投げる。
 */
export function catalogCard(
  name: string,
  document: CatalogDocument,
  example: unknown,
): { readonly text: string; readonly definitions: readonly string[] } {
  const fragment = document.components[name]
  if (fragment === undefined) {
    throw new Error(`カタログに無い部品: ${name}`)
  }
  const definitions = referencedDefinitions(fragment, document.$defs)
  const card = {
    component: name,
    schema: fragment,
    $defs: Object.fromEntries(definitions.map((def) => [def, document.$defs[def]])),
    ...(example === undefined ? {} : { example }),
  }
  return { text: JSON.stringify(card), definitions }
}

export type CatalogDocument = {
  readonly $defs: Readonly<Record<string, unknown>>
  readonly components: Readonly<Record<string, unknown>>
}

/** 書き手の出力の全文を判定する。JSON の配列が取れなければ入力検査の層で落ちる。 */
export function judgeOutput(text: string): Judgement {
  const components = extractComponents(stripDeclaration(text))
  if (components === undefined) {
    return {
      faults: [{ source: "schema", code: "not-a-json-array" }],
      retryText: `Input validation error: Invalid arguments for tool ${REPORT_TOOL_NAME}: components が JSON の配列になっていない`,
      sectionCount: 0,
      usedControls: false,
      componentNames: [],
    }
  }
  return judgeComponents(components)
}

/** `components` 引数の定義の字数。`full` は a2uiInputShape と同じ形の JSON Schema 全部、`names` は名前の列挙と引く口。 */
export function toolDefinitionChars(loading: Loading): {
  readonly total: number
  readonly cardAverage: number
  readonly cardMax: number
} {
  const cards = Object.keys(REPORT_COMPONENT_SCHEMAS).map(
    (name) => catalogCard(name, SECTIONS_CATALOG_DOCUMENT, undefined).text.length,
  )
  const cardAverage = Math.round(cards.reduce((sum, size) => sum + size, 0) / cards.length)
  const cardMax = Math.max(...cards)
  if (loading === "full") {
    const schema = z.toJSONSchema(z.array(a2uiReportComponentSchema), { io: "input" })
    return {
      total: JSON.stringify(schema).length + REPORT_A2UI_COMPONENTS_DESCRIPTION.length,
      cardAverage,
      cardMax,
    }
  }
  if (loading === "mixed") {
    const loaded = a2uiReportComponentSchema.options.filter((option) =>
      isMixedFull(option.shape.component.value),
    )
    const schema = z.toJSONSchema(z.array(z.union(loaded)), { io: "input" })
    return {
      total:
        JSON.stringify(schema).length +
        namesListText(restComponentNames()).length +
        REPORT_A2UI_COMPONENTS_DESCRIPTION.length +
        PART_CARD_TOOL_DESCRIPTION.length,
      cardAverage,
      cardMax,
    }
  }
  return {
    total:
      namesListText(Object.keys(COMPONENT_PURPOSES)).length +
      REPORT_A2UI_COMPONENTS_DESCRIPTION.length +
      PART_CARD_TOOL_DESCRIPTION.length,
    cardAverage,
    cardMax,
  }
}

/** 版の条件で書き手が受け取る定義の字数。版の目録の JSON と `components` 引数の説明。 */
export function eraToolDefinitionChars(era: CatalogEra): number {
  return JSON.stringify(eraCatalogDocument(era)).length + REPORT_A2UI_COMPONENTS_DESCRIPTION.length
}

/** 載せ方 × 操作の有無ごとの集計の行。 */
export function summarizeCases(results: readonly CaseResult[]): readonly SummaryRow[] {
  const groups = Map.groupBy(
    results,
    (result) => `${result.loading}\t${groupLabelOf(result.topic)}`,
  )
  return [...groups.entries()].toSorted().map(([key, rows]) => {
    const [loading = "", controls = ""] = key.split("\t")
    const outcomes = rows.map(outcomeOf)
    const retried = rows.filter((row) => row.retry !== "none")
    const measured = rows.filter((row): row is MeasuredCaseResult => row.retry === "measured")
    const faultCodes = rows.flatMap((row) =>
      row.firstFaults.map((fault) => `${fault.source}:${fault.code}`),
    )
    const counts: SummaryCounts = {
      loading,
      controls,
      count: rows.length,
      firstPass: outcomes.filter((outcome) => outcome === "first-pass").length,
      fixed: outcomes.filter((outcome) => outcome === "fixed").length,
      unfixed: outcomes.filter((outcome) => outcome === "unfixed").length,
      sectionMatch: rows.filter((row) => row.firstSectionCount === row.sections).length,
      pathFaults: faultCodes.filter((code) => code.startsWith("structure:filter-")).length,
      usedControls: rows.filter((row) => row.usedControls).length,
      calls: rows.reduce((sum, row) => sum + row.calls, 0),
      unpulledFaults: rows.filter((row) => row.pulledCards === 0 && row.firstFaults.length > 0)
        .length,
      unpulled: rows.filter((row) => row.pulledCards === 0).length,
      retried: retried.length,
      retryCalls: retried.length,
      reasons: tally(faultCodes),
    }
    return measured.length === 0
      ? { ...counts, measured: false }
      : {
          ...counts,
          measured: true,
          firstCharsAverage: Math.round(sumBy(measured, (row) => row.firstChars) / measured.length),
          retryCharsAverage: Math.round(sumBy(measured, (row) => row.retryChars) / measured.length),
        }
  })
}

// 字数の平均は、再試行して出力の字数が残っている結果があるときだけ持つ
export type SummaryRow =
  | (SummaryCounts & { readonly measured: false })
  | (SummaryCounts & {
      readonly measured: true
      readonly firstCharsAverage: number
      readonly retryCharsAverage: number
    })

type SummaryCounts = {
  readonly loading: string
  readonly controls: string
  readonly count: number
  readonly firstPass: number
  readonly fixed: number
  readonly unfixed: number
  readonly sectionMatch: number
  readonly pathFaults: number
  readonly usedControls: number
  readonly calls: number
  // カードを引かずに書いた件数と、そのうち最初の出力が落ちた件数
  readonly unpulled: number
  readonly unpulledFaults: number
  readonly retried: number
  readonly retryCalls: number
  readonly reasons: string
}

/** 出力から JSON の配列を取り出す。コードフェンスや前後の説明は読み飛ばす。無ければ undefined。 */
export function extractComponents(text: string): readonly unknown[] | undefined {
  const start = text.indexOf("[")
  const end = text.lastIndexOf("]")
  if (start < 0 || end <= start) {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1))
    return Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** 本番の `report` の検査と同じ順で判定する。入力検査（部品ごとの形）が先で、通ったら構造の検査。 */
function judgeComponents(components: readonly unknown[]): Judgement {
  const sectionCount = components.filter(
    (component) => isPlainObject(component) && component["component"] === "Section",
  ).length
  const usedControls = components.some(usesControl)
  const componentNames = usedComponentNames(components)
  const placed = placedFigureOf(components)
  const issues = components.flatMap((component, index) => {
    const parsed = a2uiReportComponentSchema.safeParse(component)
    return parsed.success
      ? []
      : parsed.error.issues.map((issue) => ({
          ...issue,
          path: ["components", index, ...issue.path],
        }))
  })
  if (issues.length > 0) {
    return {
      faults: issues.map((issue) => ({ source: "schema", code: schemaCodeOf(issue) })),
      retryText: `Input validation error: Invalid arguments for tool ${REPORT_TOOL_NAME}: ${JSON.stringify(issues)}`,
      sectionCount,
      usedControls,
      componentNames,
      ...placed,
    }
  }
  const structure = a2uiStructureFaults(components, "sections")
  return {
    faults: structure.map((fault) => ({ source: "structure", code: fault.kind })),
    retryText: structure.length === 0 ? "" : a2uiValidationFailedText(structure),
    sectionCount,
    usedControls,
    componentNames,
    ...placed,
  }
}

function groupLabelOf(topic: TopicId): string {
  if (isFaultTopic(topic)) {
    return "違反を促す"
  }
  return isControlTopic(topic) ? "操作あり" : "操作無し"
}

/** 一発・直った・直らない。再試行しなかった（一発で通った）ときは `retry` が `none`。 */
function outcomeOf(result: CaseResult): Outcome {
  if (result.firstFaults.length === 0) {
    return "first-pass"
  }
  return result.retry !== "none" && result.retryFaults.length === 0 ? "fixed" : "unfixed"
}

const LOADING_LABELS = { full: "A", names: "B", mixed: "C" } as const satisfies Record<
  Loading,
  string
>

function condition(
  loading: Loading,
  topic: TopicId,
  sections: number,
  withExample: boolean,
  repeat: number,
): TrialCondition {
  const suffix = repeat === 1 ? "" : `-r${String(repeat)}`
  return {
    id: `${LOADING_LABELS[loading]}-${topic}-n${String(sections)}-${withExample ? "ex" : "noex"}${suffix}`,
    loading,
    topic,
    sections,
    withExample,
    guide: "none",
  }
}

function namesListText(names: readonly string[]): string {
  return Object.entries(COMPONENT_PURPOSES)
    .filter(([name]) => names.includes(name))
    .map(([name, purpose]) => `- ${name}: ${purpose}`)
    .join("\n")
}

function isMixedFull(name: string): boolean {
  const loaded: readonly string[] = MIXED_FULL_COMPONENTS
  return loaded.includes(name)
}

function restComponentNames(): readonly string[] {
  return Object.keys(COMPONENT_PURPOSES).filter((name) => !isMixedFull(name))
}

/** 版の目録。版で除く部品を外して `$defs` を残りが参照する分に絞り、`Report.figure` に版の説明を付ける。 */
function eraCatalogDocument(era: CatalogEra): CatalogDocument {
  const omitted: readonly string[] = CATALOG_ERAS[era].omitted
  const narrowed = narrowedCatalogDocument(
    SECTIONS_CATALOG_DOCUMENT,
    (name) => !omitted.includes(name),
  )
  const report = narrowed.components["Report"]
  const properties = isPlainObject(report) ? report["properties"] : undefined
  const figure = isPlainObject(properties) ? properties["figure"] : undefined
  if (!isPlainObject(report) || !isPlainObject(properties) || !isPlainObject(figure)) {
    throw new Error("目録の Report に figure の欄が無い")
  }
  const described = { ...figure, description: CATALOG_ERAS[era].figureDescription }
  return {
    ...narrowed,
    components: {
      ...narrowed.components,
      Report: { ...report, properties: { ...properties, figure: described } },
    },
  }
}

/** カタログ文書のうち、`keep` が残す部品の断片と、断片が参照する `$defs` だけ。 */
function narrowedCatalogDocument(
  document: CatalogDocument,
  keep: (name: string) => boolean,
): CatalogDocument {
  const components = Object.fromEntries(
    Object.entries(document.components).filter(([name]) => keep(name)),
  )
  const definitions = referencedDefinitions(Object.values(components), document.$defs)
  return {
    ...document,
    $defs: Object.fromEntries(definitions.map((def) => [def, document.$defs[def]])),
    components,
  }
}

function referencedDefinitions(
  fragment: unknown,
  definitions: Readonly<Record<string, unknown>>,
): readonly string[] {
  const found = new Set<string>()
  const visit = (node: unknown): void => {
    for (const reference of localReferences(node)) {
      if (found.has(reference)) {
        continue
      }
      if (!(reference in definitions)) {
        throw new Error(`$defs に無い参照: ${reference}`)
      }
      found.add(reference)
      visit(definitions[reference])
    }
  }
  visit(fragment)
  return [...found]
}

function localReferences(node: unknown): readonly string[] {
  if (Array.isArray(node)) {
    return node.flatMap(localReferences)
  }
  if (!isPlainObject(node)) {
    return []
  }
  return Object.entries(node).flatMap(([key, value]) => {
    if (key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")) {
      return [value.slice("#/$defs/".length)]
    }
    return localReferences(value)
  })
}

function usesControl(component: unknown): boolean {
  if (!isPlainObject(component)) {
    return false
  }
  return component["sortable"] === true || component["filterable"] === true
}

function schemaCodeOf(issue: z.core.$ZodIssue): string {
  return issue.code === "invalid_union"
    ? "invalid_union"
    : `${issue.code}:${issue.path.slice(2).join(".")}`
}

function tally(codes: readonly string[]): string {
  const counts = Map.groupBy(codes, (code) => code)
  return (
    [...counts.entries()]
      .toSorted((left, right) => right[1].length - left[1].length)
      .map(([code, rows]) => `${code} ${String(rows.length)}`)
      .join(", ") || "なし"
  )
}
