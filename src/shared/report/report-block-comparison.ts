// 表・対応表・見比べ・数・候補の採否・選択肢の比較・決定の一覧の塊の形。

import { isPlainObject } from "remeda"
import { z } from "zod"

import { partCardNote } from "./part-card-note.ts"
import { compareSideSchema } from "./report-block-diagram.ts"
import {
  aside,
  type DeepReadonly,
  fold,
  inlineText,
  nonEmpty,
  omittable,
  REPORT_CELL_STATUSES,
  REPORT_TONES,
  toneLegendSchema,
} from "./report-block-field.ts"

const statusCellSchema = partCardNote(
  z.object({ status: z.enum(REPORT_CELL_STATUSES), text: inlineText }),
  "状態のセル。記号付きの印で描くので、状態を言う文字も text に書く",
)

const cellSchema = z.union([
  inlineText,
  statusCellSchema,
  partCardNote(
    z.object({ from: inlineText, to: inlineText }),
    "変わったセル（A → B と書かず前と後に分ける。状態は隣の列に置く）",
  ),
  z.object({
    tag: inlineText,
    tone: partCardNote(
      z.enum(REPORT_TONES).optional(),
      "札の色（a〜e）。表の legend に書いた色だけが付き、省けば1色。状態は status のセルで書き、色で言わない",
    ),
  }),
])

const tableCellsSchema = z.array(cellSchema).meta({ id: "TableCells" })

const tableRowSchema = z.union([
  tableCellsSchema,
  z.object({
    cells: tableCellsSchema,
    emphasis: z.literal(true).optional(),
    detail: partCardNote(inlineText.optional(), "セルに入らない行ごとの詳しい中身。開いて読む"),
    depth: partCardNote(
      z.number().int().min(1).max(3).optional(),
      "1列目の字下げの段。親の行の直下に1段深く置く",
    ),
    best: partCardNote(z.number().int().min(0).optional(), "この行で最良のセルの列（0始まり）"),
  }),
])

type TableRow = DeepReadonly<z.infer<typeof tableRowSchema>>
export type TableCell = DeepReadonly<z.infer<typeof cellSchema>>

export function tableRowCells(row: TableRow): readonly TableCell[] {
  return "cells" in row ? row.cells : row
}

export function isEmphasisRow(row: TableRow): boolean {
  return "emphasis" in row && row.emphasis === true
}

export function tableRowDetail(row: TableRow): string | undefined {
  return "detail" in row ? row.detail : undefined
}

/** 行のセルの地の文（文字・`text`・`tag`。ほかのセルは空）と、あれば行の詳細。 */
export function tableRowTexts(row: TableRow): readonly string[] {
  const detail = tableRowDetail(row)
  const cells = tableRowCells(row).map((cell) =>
    typeof cell === "string" ? cell : "text" in cell ? cell.text : "tag" in cell ? cell.tag : "",
  )
  return detail === undefined ? cells : [...cells, detail]
}

export function tableRowDepth(row: TableRow): number {
  return "depth" in row ? (row.depth ?? 0) : 0
}

export function tableRowBest(row: TableRow) {
  return "best" in row ? row.best : undefined
}

export const MIN_TABLE_COLUMNS = 2

export const MIN_TABLE_ROWS = 1

export const tableBlockSchema = z
  .object({
    kind: z.literal("table"),
    title: partCardNote(
      inlineText,
      "セルに無いことだけ: 何を並べた表か・並べた基準・数の出どころ。数と向きで主張を言う1文。評価語なし",
    ),
    columns: partCardNote(z.array(inlineText).min(MIN_TABLE_COLUMNS), "列は5つまで"),
    rows: partCardNote(
      z.array(tableRowSchema).min(MIN_TABLE_ROWS),
      "行ごとのセル。数は columns と揃える。セルは1行、空にせず「なし」と書く",
    ),
    rest: omittable(inlineText, ""),
    emphasisColumn: partCardNote(
      z.number().int().min(0).optional(),
      "案を列に並べた表で採った案の列（0始まり）",
    ),
    heat: partCardNote(
      z.object({ from: z.number().int().min(0), to: z.number().int().min(0) }).optional(),
      "数の列の範囲（0始まり・両端含む）を濃淡で塗る。範囲は0以上の数だけ",
    ),
    totals: partCardNote(
      z.literal(true).optional(),
      "heat の範囲の行と列の合計「計」を描く側が足す",
    ),
    legend: partCardNote(
      omittable(toneLegendSchema, []),
      "札の色（tag のセルの tone）ごとの意味。色は凡例に書いた色だけに付き、凡例が無ければ札は1色。表で使った色だけを題の下に描く",
    ),
    fold,
    aside,
  })
  .describe(
    "比較・対応・件数。同じ形の項目が2つ以上並んだら表（候補の採否は options、交点が状態の印なら matrix）。行は大きさか重要度の順（1列目のあいうえお順にしない）。単位は見出しに1回だけ書きセルに書かない。セルは語句・数・状態にする（セルの平均が35字以上の列は差し戻し。文の列は label 付きの list か文の部品へ）",
  )

export const REPORT_MATRIX_STATUSES = ["ok", "warn", "ng", "na"] as const

const matrixStatusSchema = z.enum(REPORT_MATRIX_STATUSES)

const matrixCellSchema = z.union([
  matrixStatusSchema,
  z.object({ status: matrixStatusSchema, note: inlineText.max(12) }),
])

export type MatrixCell = DeepReadonly<z.infer<typeof matrixCellSchema>>

export const matrixBlockSchema = z
  .object({
    kind: z.literal("matrix"),
    title: inlineText,
    columns: z.array(inlineText).min(1),
    rows: z.array(z.object({ name: inlineText, cells: z.array(matrixCellSchema) })).min(1),
    emphasisColumn: partCardNote(
      z.number().int().min(0).optional(),
      "採った列（0始まり）。見出しに「推奨」",
    ),
    footer: partCardNote(
      z
        .array(z.object({ name: inlineText, cells: z.array(inlineText) }))
        .max(3)
        .optional(),
      "末尾の値の行（月額・印の数）",
    ),
    fold,
    aside,
  })
  .describe(
    "行×列の交点が状態の印（短い補足も添えられる）の対応表（機能×条件）。交点に文や数が要るなら table。案を観点ごとに比較して採否を付けるなら OptionCompare",
  )

const COMPARE_RELATIONS = ["versus", "before-after"] as const

// kind の無い側（旧い形）は points として読む
const headedCompareSideSchema = z.preprocess(
  (side) => (isPlainObject(side) && side.kind === undefined ? { ...side, kind: "points" } : side),
  compareSideSchema.and(z.object({ heading: omittable(inlineText, "") })),
)

export const compareBlockSchema = z
  .object({
    kind: z.literal("compare"),
    title: inlineText,
    relation: omittable(z.enum(COMPARE_RELATIONS), "versus"),
    sides: z.array(headedCompareSideSchema).min(2).max(2),
    fold,
    aside,
  })
  .describe(
    "2つを左右に並べて比較する（案A と案B も、画面の撮影・構造の前と後も）。relation が versus（既定）なら対等な2つで、側の heading がラベル。before-after なら左が前・右が後で間に矢印、ラベルは「前」「後」（heading はラベルに添える）。側ごとに image / code / points / mermaid / graph / svg のどれか（左右で違ってよい。名前のつながりの前後は graph の側、時間の順の前後は mermaid の側）。1行の設定や文言の変更には使用しない。ファイル名の箇条書きで変更を説明しない。採否は options、値を整列するなら table（3つ以上も table）。数の前後は stats の before、行ごとの差分は code の diff。案を観点ごとに比較して採否を付けるなら OptionCompare",
  )

/** 質問の添え書きの `compare`。書けるのは対等な2つの見出しと箇条だけで、読んだ値は `compare` の塊と同じ形。 */
export const pointsCompareBlockSchema = z
  .object({
    kind: z.literal("compare"),
    title: inlineText,
    sides: z
      .array(
        z.object({
          heading: inlineText,
          points: z.array(inlineText).min(1),
        }),
      )
      .min(2)
      .max(2),
    fold,
    aside,
  })
  .describe(
    "2つを同時に比較する（案A と案B）。変更の前と後は、画像・コードの側も書ける report の Compare（relation: before-after）。側ごとに見出しと短い箇条。採否は options、値を整列するなら table（3つ以上も table）",
  )
  .transform((block) => ({
    ...block,
    relation: "versus" as const,
    sides: block.sides.map((side) => ({ kind: "points" as const, ...side })),
  }))

export const statItemsSchema = z
  .array(
    z.object({
      before: omittable(z.string(), ""),
      value: z.string(),
      total: partCardNote(
        omittable(z.string(), ""),
        "全体の数（割合をバーで添える。value が全体のうちの数のとき）",
      ),
      label: inlineText,
      series: partCardNote(
        omittable(z.array(z.number()), []),
        "推移の数の並び（3つ以上。省いてよい）。value の左に折れ線で添える",
      ),
      better: partCardNote(
        omittable(z.enum(["up", "down", ""]), ""),
        "before と value が数のとき、増えて良いなら up・減って良いなら down",
      ),
      target: partCardNote(
        omittable(z.string(), ""),
        "目標の値（value と同じ単位の数だけ。例: 99.9%。以上・以下などの語を付けない）。以上か以下かは better が言う（up は以上、down は以下）。達否は tsukumo が value と比べて印にする",
      ),
      targetGap: partCardNote(
        omittable(z.string(), ""),
        "目標との差（例: −0.08pt）。書き手が書き、tsukumo は計算しない。省いてよい",
      ),
      change: partCardNote(
        omittable(z.string(), ""),
        "前との差の字（例 −5件（−11.9%））。向きは better で付く",
      ),
    }),
  )
  .min(3)
  .max(4)

/** `report` の `keyFigures`（結論の直下に並べる、結論の判断に効く数）。項目の形は `stats` の `items` と同じ。 */
export const keyFiguresSchema = statItemsSchema

export type KeyFigures = DeepReadonly<z.infer<typeof keyFiguresSchema>>

/** `report` の `keyFigureConditions`（`keyFigures` の数を計測した条件）。 */
export const keyFigureConditionsSchema = z.object({
  runs: z.number().int().min(1).describe("回数"),
  subject: nonEmpty(z.string().trim()).describe("対象"),
  method: nonEmpty(z.string().trim()).describe("手段（コマンドや道具）"),
  at: nonEmpty(z.string().trim()).optional().describe("時刻"),
})

export type KeyFigureConditions = DeepReadonly<z.infer<typeof keyFigureConditionsSchema>>

/** 読み戻した `keyFigures`。「無い」と形の崩れは空の配列に畳む。 */
export function parseKeyFigures(value: unknown): KeyFigures {
  const parsed = keyFiguresSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

export const statsBlockSchema = z
  .object({
    kind: z.literal("stats"),
    items: statItemsSchema,
    fold,
    aside,
  })
  .describe(
    "結論に効く数（件数・前後の差）。数が3〜4個並び、前後か推移を見せるとき。推移の形が要る数には series、増減の良い向きが要る数には better、目標と比較するなら target",
  )

const REPORT_OPTION_VERDICTS = ["adopt", "consider", "reject"] as const

export const optionsBlockSchema = z
  .object({
    kind: z.literal("options"),
    title: inlineText,
    items: z
      .array(
        z.object({
          name: inlineText,
          verdict: z.enum(REPORT_OPTION_VERDICTS),
          reason: inlineText,
        }),
      )
      .min(2),
    fold,
    aside,
  })
  .describe(
    "候補を比較して採る・検討・採らないを言うとき。採る → 検討 → 採らないの順に書く（崩れると並べ替える）。書いた順に1起点の番号を振って描く。案を観点ごとに比較して採否を付けるなら OptionCompare、論点が複数で決定者を残すなら Decisions",
  )

const OPTION_COMPARE_VERDICTS = ["recommend", "adopt", "reject"] as const

type OptionCompareVerdict = (typeof OPTION_COMPARE_VERDICTS)[number]

export const optionCompareBlockSchema = z
  .object({
    kind: z.literal("optionCompare"),
    title: inlineText,
    options: partCardNote(
      z
        .array(
          z.object({
            name: inlineText,
            summary: partCardNote(inlineText, "案の要旨を1文"),
            picture: partCardNote(
              omittable(z.string(), ""),
              "案の見本の画像のパス（Picture の path と同じ）。省いてよい",
            ),
            verdict: partCardNote(
              z.enum(OPTION_COMPARE_VERDICTS).optional(),
              "recommend は推奨で1案まで。決めたあとは全部の案に adopt（採用）か reject（不採用）。省けば印なし",
            ),
          }),
        )
        .min(2)
        .max(4),
      "案の並び。書いた順に左から列になる",
    ),
    criteria: partCardNote(
      z
        .array(
          z.object({
            name: inlineText,
            values: z.array(z.union([inlineText.trim(), statusCellSchema])),
          }),
        )
        .min(1),
      "観点の行。values は options と同じ数・同じ順で、値は文か状態のセル。材料に無い評価は推して埋めず空の文字列にする（「評価の記録なし」と描く）",
    ),
    fold,
    aside,
  })
  .superRefine(addOptionCompareIssues)
  .describe(
    "案を2〜4件並べ、観点ごとの値と推奨か採否の印で比較する（案が列・観点が行）。機能×条件の可否は matrix、1つの論点の候補と理由だけなら options、前後の対は compare",
  )

export function addOptionCompareIssues(
  block: {
    readonly options: readonly { readonly verdict?: OptionCompareVerdict }[]
    readonly criteria: readonly { readonly name: string; readonly values: readonly unknown[] }[]
  },
  context: z.core.$RefinementCtx,
): void {
  const count = block.options.length
  block.criteria.forEach((criterion, index) => {
    if (criterion.values.length !== count) {
      context.addIssue({
        code: "custom",
        message: `${String(index + 1)}行目の観点（${criterion.name}）の values を options と同じ${String(count)}個にする（案の並びの順）`,
        path: ["criteria", index, "values"],
      })
    }
  })
  if (block.options.filter((option) => option.verdict === "recommend").length > 1) {
    context.addIssue({
      code: "custom",
      message: "verdict の recommend は1案までにする",
      path: ["options"],
    })
  }
  if (block.options.some(isDecidedOption) && !block.options.every(isDecidedOption)) {
    context.addIssue({
      code: "custom",
      message:
        "adopt か reject を使うなら、全部の案の verdict を adopt か reject にする（recommend と混ぜない）",
      path: ["options"],
    })
  }
}

/** 採用か不採用の印を持つ案か。 */
export function isDecidedOption(option: { readonly verdict?: OptionCompareVerdict }): boolean {
  return option.verdict === "adopt" || option.verdict === "reject"
}

const DECISION_DECIDERS = ["user", "delegated", "writer"] as const

const decisionOptionSchema = z.object({
  mark: partCardNote(
    omittable(z.string().trim(), ""),
    "案の記号（1b など）。案に記号を振っていなければ省く。name に含めない",
  ),
  name: partCardNote(nonEmpty(z.string().trim()), "案の短い名前（句）"),
})

export const decisionsBlockSchema = z
  .object({
    kind: z.literal("decisions"),
    title: inlineText,
    items: z
      .array(
        z.object({
          topic: nonEmpty(z.string().trim()),
          adopted: decisionOptionSchema,
          reason: partCardNote(
            omittable(z.string().trim(), ""),
            "決定の理由。材料に無ければ省く（決定者が利用者でなく退けた案があれば、理由の位置に「理由の記録なし」と描く）。退けた案の理由を言い換えて入れない",
          ),
          by: partCardNote(
            z.enum(DECISION_DECIDERS),
            "user は利用者が決めた・delegated は利用者に任されて書き手が決めた・writer は書き手が聞かずに決めた",
          ),
          rejected: partCardNote(
            omittable(
              z.array(decisionOptionSchema.extend({ reason: nonEmpty(z.string().trim()) })),
              [],
            ),
            "採らなかった案と理由。無ければ省く",
          ),
        }),
      )
      .min(1),
    fold,
    aside,
  })
  .describe(
    "論点ごとの決定・理由・決定者を並べる。1つの論点の候補と理由だけなら Options、案を観点で比較するなら OptionCompare",
  )
