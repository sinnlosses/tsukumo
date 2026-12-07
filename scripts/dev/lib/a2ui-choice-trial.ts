// 書く前の手引き（材料の形の宣言と部品の引き方の目安）が部品の選びを変えるかと、
// 主役の欄に置かれる部品が第 1 フェーズの導入の前後で変わるかを測る、条件・依頼の文・集計。
// 外のプロセスを起こさない純粋な部品だけを持つ。

import { entries, isPlainObject, sumBy, unique } from "remeda"

import { REPORT_PART_CHOICE_GUIDE } from "../../../src/server/report/core/prompt/report-notation.ts"
import { reportFigureDescription } from "../../../src/server/report/core/prompt/report-tool.ts"
import type { REPORT_COMPONENT_SCHEMAS } from "../../../src/shared/report/a2ui-report-catalog.ts"
import { LEAF_COMPONENTS } from "../../../src/shared/report/leaf-component-table.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../src/shared/session/session-default.ts"
import { NEUTRAL_TOPICS, PLACED_FIGURE_TOPICS, type TopicId } from "./a2ui-trial-topic.ts"

/**
 * 書く前の手引き。`declare` は材料の形を先に書かせるだけ、`decide` は材料の形から部品を引く目安も依頼文に添える。
 * `shipped` は記法の条の文面を、本番と同じ system prompt の末尾に足す。
 */
export type Guide = "none" | "declare" | "decide" | "shipped"

const DECLARATION_PREFIX = "DECLARE"

const DECLARE_CLAUSE = [
  `書き始める前に、次の 2 行を先に出力する。各行は ${DECLARATION_PREFIX} で始め、角括弧は使わない。そのあとで JSON の配列を出力する。`,
  `${DECLARATION_PREFIX} 読み手が決めること: <1 文>`,
  `${DECLARATION_PREFIX} 材料の形: <件数・型（名前・順序・時間・量）・関係（比べる・順位・内訳・推移・手順）を 1 文>`,
].join("\n")

const LAYOUT_COMPONENTS: readonly string[] = ["Row", "Column", "Card", "Tabs"]

/** 部品の選びの集計で図として数える部品名。描くと図になる内容部品に、図の番号を取る Compare・Stats・Plot を足す。 */
const CHOICE_TRIAL_FIGURE_COMPONENTS: readonly string[] = [
  ...entries(LEAF_COMPONENTS)
    .filter(([, row]) => row.diagram === true)
    .map(([component]) => component),
  ...(["Compare", "Stats", "Plot"] as const satisfies readonly (keyof typeof LEAF_COMPONENTS)[]),
]

/** ADR 0112 の第 1 フェーズで、主役の欄に置けるようにした図でない部品。 */
const STAGE_ONE_PLACED_COMPONENTS = [
  "OptionCompare",
  "Decisions",
] as const satisfies readonly (keyof typeof REPORT_COMPONENT_SCHEMAS)[]

/** 第 1 フェーズの導入前（before）と今（after）。 */
export type CatalogEra = "before" | "after"

// 第 1 フェーズのマージ（f7f688e1c）の親にあった文面の写し。図の説明は既定の図の設定（chart）の版
const BEFORE_FIGURE_DESCRIPTION =
  "図1つ（図の部品の ID。同じ部品を節には置かない）。利用者は図を主に読む設定。" +
  "次のどれかがあれば図の部品（image・mermaid・graph・svg・timeline・compare・chart・stats・plot）を置く: " +
  "名前が3つ以上出てきてつながる・流れや分岐がある・主体どうしのやり取りの順や状態の移り変わりがある・構造の前後がある・数が3つ以上ある。" +
  "無ければ省く。表（Table）・箇条書きは図の部品ではないので、節に置く。" +
  "図にできる材料（3行以上の表・3項目以上の番号つきの手順・流れや前後の部品・400字以上の文）を図にせずセクションに置くと差し戻す。" +
  "図を先に決め、表と文は図に載らない細部だけにする。"

const BEFORE_PART_CHOICE_GUIDE =
  "**部品は材料の形から引く。** 書く前に、読み手が決めることと材料の形を決める。" +
  "2 案の比較・前後は `Compare`（`relation: before-after`）、案の採否と理由は `Options`、名前がつながる流れ・分岐・状態の移り変わりは `Graph`（原因の型分け・層は囲み）、" +
  "主体どうしのやり取りの順だけ `Mermaid`、" +
  "数の大きさと前後は `Chart`・`keyFigures`、済み・未了の並びは `ItemList` の check、" +
  "試した手の成否は `Trace`、" +
  "名前と値の対は `DescriptionList`、" +
  "複数の観点で揃える 3 行以上だけ `Table`、文で足りる説明は `Paragraph`。" +
  "題材が合えば: いつ何が起きどこで延びたかは `Timeline`（区間の長さを比べるだけなら `Chart` の span）、" +
  "案×観点の可否の格子は `Matrix`、" +
  "相関・分布・目標に対する値は `Plot`、同じ軸の図を群ごとに並べるなら `ChartGrid`、" +
  "原文をそのまま引くなら `Quote`（コード・コマンド・エラー文は `Code`）、前提の値で結論が変わるなら `ParameterSlider`"

/** 版ごとの、目録から除く部品・`Report.figure` の説明・system prompt の末尾に足す部品の引き方の条。 */
export const CATALOG_ERAS = {
  before: {
    omitted: STAGE_ONE_PLACED_COMPONENTS,
    figureDescription: BEFORE_FIGURE_DESCRIPTION,
    choiceGuide: BEFORE_PART_CHOICE_GUIDE,
  },
  after: {
    omitted: [],
    figureDescription: reportFigureDescription(BUILTIN_SESSION_DEFAULT.figurePreference),
    choiceGuide: REPORT_PART_CHOICE_GUIDE,
  },
} as const satisfies Record<
  CatalogEra,
  {
    readonly omitted: readonly string[]
    readonly figureDescription: string
    readonly choiceGuide: string
  }
>

export type ChoiceCondition = {
  readonly id: string
  readonly loading: "full"
  readonly topic: TopicId
  readonly sections: number
  readonly withExample: boolean
  readonly guide: Guide
  readonly era?: CatalogEra
}

export type ChoiceResult = {
  readonly guide: Guide
  readonly firstFaults: readonly unknown[]
  readonly componentNames: readonly string[]
  // 最初の出力の字数。生の出力が残っていない結果は undefined
  readonly firstChars?: number
}

export type ChoiceRow = {
  readonly guide: Guide
  readonly count: number
  readonly readable: number
  readonly firstPass: number
  readonly table: number
  readonly layout: number
  readonly figure: number
  // 1 件あたりの部品の種類の平均（Report・Section を含む）
  readonly kinds: number
  // 最初の出力の平均字数。字数の分かる結果が無ければ 0
  readonly chars: number
}

export type PlacedFigureResult = {
  readonly era: CatalogEra
  readonly topic: TopicId
  readonly firstFaults: readonly unknown[]
  // 差し戻したあとの出力の違反。一発で通った結果には無い
  readonly retryFaults?: readonly unknown[]
  // 最初の出力の主役の欄の部品の名前
  readonly placedFigure?: string
  readonly firstChars?: number
}

export type PlacedFigureRow = {
  readonly era: CatalogEra
  readonly topic: TopicId
  readonly count: number
  readonly firstPass: number
  readonly fixed: number
  readonly unfixed: number
  // 主役の欄に STAGE_ONE_PLACED_COMPONENTS のどれかが置かれた件数
  readonly stageOnePlaced: number
  // 主役の欄の部品の内訳（「OptionCompare 4, なし 1」）
  readonly placed: string
  readonly chars: number
}

/** 部品の選びを測る条件。形を指定しない題材を、手引きの 4 通りで書かせる（載せ方は全部載せ、例つき、節は 3）。 */
export function choiceTrialConditions(): readonly ChoiceCondition[] {
  const guides: readonly Guide[] = ["none", "declare", "decide", "shipped"]
  return NEUTRAL_TOPICS.flatMap((topic) =>
    guides.flatMap((guide) =>
      [1, 2].map((repeat): ChoiceCondition => ({
        id: `K-${topic}-${guide}${repeat === 1 ? "" : `-r${String(repeat)}`}`,
        loading: "full",
        topic,
        sections: 3,
        withExample: true,
        guide,
      })),
    ),
  )
}

/** 主役の欄に置かれる部品を測る条件。3 案の推しと複数の論点の決定の題材を、版ごとに 5 回書かせる（載せ方は全部載せ、例つき、節は 3）。 */
export function placedFigureTrialConditions(): readonly ChoiceCondition[] {
  const eras: readonly CatalogEra[] = ["before", "after"]
  return PLACED_FIGURE_TOPICS.flatMap((topic) =>
    eras.flatMap((era) =>
      [1, 2, 3, 4, 5].map((repeat): ChoiceCondition => ({
        id: `P-${topic}-${era}${repeat === 1 ? "" : `-r${String(repeat)}`}`,
        loading: "full",
        topic,
        sections: 3,
        withExample: true,
        guide: "none",
        era,
      })),
    ),
  )
}

/** 依頼文の後ろに足す手引き。`none` と `shipped` は何も足さない。 */
export function guideClause(guide: Guide): string {
  switch (guide) {
    case "none":
    case "shipped":
      return ""
    case "declare":
      return `\n\n${DECLARE_CLAUSE}`
    case "decide":
      return `\n\n${DECLARE_CLAUSE}\n\n${REPORT_PART_CHOICE_GUIDE}`
  }
}

/** system prompt の末尾に足す手引き。`shipped` だけが、記法の条の文面を足す。 */
export function guideSystemClause(guide: Guide): string {
  return guide === "shipped" ? `\n\n${REPORT_PART_CHOICE_GUIDE}` : ""
}

/** 書き手の返答から、書く前の宣言の行（`DECLARE` で始まる行）を除く。 */
export function stripDeclaration(reply: string): string {
  return reply
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(DECLARATION_PREFIX))
    .join("\n")
}

/** 出力の部品の一覧に現れた部品の名前（重複無し）。 */
export function usedComponentNames(components: readonly unknown[]): readonly string[] {
  const names = components.flatMap((component) =>
    isPlainObject(component) && typeof component["component"] === "string"
      ? [component["component"]]
      : [],
  )
  return unique(names)
}

/** 根（id が root の Report）の `figure` が指す部品の名前。`figure` が無い・指す先が無ければ欄を持たない。 */
export function placedFigureOf(components: readonly unknown[]): {
  readonly placedFigure?: string
} {
  const objects = components.filter(isPlainObject)
  const figure = objects.find(
    (component) => component["id"] === "root" && component["component"] === "Report",
  )?.["figure"]
  const name = objects.find(
    (component) => typeof figure === "string" && component["id"] === figure,
  )?.["component"]
  return typeof name === "string" ? { placedFigure: name } : {}
}

/** 手引きごとの、部品の選びの集計の行。部品を使った件数は、出力が配列として読めた件数のうち、その部品を 1 つでも使ったもの。 */
export function summarizeChoice(results: readonly ChoiceResult[]): readonly ChoiceRow[] {
  const groups = Map.groupBy(results, (result) => result.guide)
  return [...groups.entries()].toSorted().map(([guide, rows]) => {
    const readable = rows.filter((row) => row.componentNames.length > 0)
    const using = (names: readonly string[]): number =>
      readable.filter((row) => row.componentNames.some((name) => names.includes(name))).length
    return {
      guide,
      count: rows.length,
      readable: readable.length,
      firstPass: rows.filter((row) => row.firstFaults.length === 0).length,
      table: using(["Table"]),
      layout: using(LAYOUT_COMPONENTS),
      figure: using(CHOICE_TRIAL_FIGURE_COMPONENTS),
      kinds: average(readable.map((row) => row.componentNames.length)),
      chars: Math.round(average(rows.flatMap((row) => row.firstChars ?? []))),
    }
  })
}

/** 題材 × 版ごとの、主役の欄の部品と通過の集計の行。結果の無い組は行を作らない。 */
export function summarizePlacedFigure(
  results: readonly PlacedFigureResult[],
): readonly PlacedFigureRow[] {
  const eras: readonly CatalogEra[] = ["before", "after"]
  const stageOne: readonly string[] = STAGE_ONE_PLACED_COMPONENTS
  return PLACED_FIGURE_TOPICS.flatMap((topic) =>
    eras.flatMap((era) => {
      const rows = results.filter((result) => result.topic === topic && result.era === era)
      if (rows.length === 0) {
        return []
      }
      const firstPass = rows.filter((row) => row.firstFaults.length === 0).length
      const fixed = rows.filter(
        (row) => row.firstFaults.length > 0 && row.retryFaults?.length === 0,
      ).length
      return [
        {
          era,
          topic,
          count: rows.length,
          firstPass,
          fixed,
          unfixed: rows.length - firstPass - fixed,
          stageOnePlaced: rows.filter(
            (row) => row.placedFigure !== undefined && stageOne.includes(row.placedFigure),
          ).length,
          placed: tally(rows.map((row) => row.placedFigure ?? "なし")),
          chars: Math.round(average(rows.flatMap((row) => row.firstChars ?? []))),
        },
      ]
    }),
  )
}

function average(values: readonly number[]): number {
  if (values.length === 0) {
    return 0
  }
  return Math.round((sumBy(values, (value) => value) / values.length) * 10) / 10
}

function tally(names: readonly string[]): string {
  return [...Map.groupBy(names, (name) => name).entries()]
    .toSorted((left, right) => right[1].length - left[1].length)
    .map(([name, rows]) => `${name} ${String(rows.length)}`)
    .join(", ")
}
