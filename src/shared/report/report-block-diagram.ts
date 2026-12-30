// 図・前後・寸法・グラフ・画像・確認済みの場面・計測値の分布・タスクの依存図の部品の形。

import { isPlainObject } from "remeda"
import { z } from "zod"

import { partCardNote } from "./part-card-note.ts"
import {
  aside,
  type DeepReadonly,
  fold,
  inlineText,
  nonEmpty,
  omittable,
  positiveNumber,
  REPORT_CELL_STATUSES,
  REPORT_TONES,
  toneLegendSchema,
} from "./report-block-field.ts"
import { type TaskGraphEdge, taskGraphOrderOf } from "./task-graph-order.ts"

const SVG_STATE_TONES = ["ok", "warn", "ng"] as const

const svgToneLegendSchema = z
  .array(z.object({ tone: z.enum([...REPORT_TONES, ...SVG_STATE_TONES]), label: inlineText }))
  .meta({ id: "SvgToneLegend" })

const graphFields = {
  direction: z.enum(["TD", "LR"]),
  source: partCardNote(
    z.string(),
    "1行1矢印。`A -> B: 語`（`: 語` は矢印のラベル。省ける。点線は `A -.> B`。前の箱へ戻る矢印は `A <- B: 語` で、B から A へ戻る戻り道に描く）。`(始点)` は始点・終点、`{分岐?}` は分岐、括弧が無ければ処理。同じ名前は同じ箱（括弧は最初の1回だけでよい）。名前にファイルの行の場所を書くなら `src/x.ts:77`（パスの直後の `:数字` はラベルの区切りにならない）。`->` の無い行は箱だけの宣言（`名前 | 説明` で説明の1行を足せる。矢印の端の名前には書けない）。変更の前後は行頭に `+ `（足した）・`- `（消した）・`~ `（変えた）を付ける（矢印の行は矢印に、箱だけの行は箱に掛かる。同じ箱に違う印は付けない）。色は行末に ` @a`〜` @e`（箱・矢印・囲みの行。名前に ` @` は書かない）。囲みは `[群の名]` だけの行で始め `[]` だけの行で閉じる（箱は最初に出た群に入り、矢印の端には別の群の箱も書ける。入れ子は2階層まで）",
  ),
  legend: omittable(toneLegendSchema, []),
}

const svgShapeSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("rect"),
      x: z.number(),
      y: z.number(),
      width: positiveNumber,
      height: positiveNumber,
      label: omittable(inlineText, ""),
      sub: omittable(inlineText, ""),
      emphasis: omittable(z.boolean(), false),
      labelAt: partCardNote(
        omittable(z.enum(["center", "top-left"]), "center"),
        "枠の題の位置。入れ子の外側の枠は top-left",
      ),
      tone: partCardNote(
        omittable(z.enum(["none", ...REPORT_TONES, ...SVG_STATE_TONES]), "none"),
        "a〜e は区別の色、ok・warn・ng は状態の色",
      ),
    }),
    z.object({
      kind: z.literal("line"),
      x1: z.number(),
      y1: z.number(),
      x2: z.number(),
      y2: z.number(),
      arrow: omittable(z.boolean(), false),
      label: omittable(inlineText, ""),
      dashed: omittable(z.boolean(), false),
      tone: omittable(z.enum(["none", ...REPORT_TONES, ...SVG_STATE_TONES]), "none"),
    }),
    z.object({
      kind: z.literal("text"),
      x: z.number(),
      y: z.number(),
      text: inlineText,
      anchor: partCardNote(
        omittable(z.enum(["start", "middle", "end"]), "start"),
        "揃え。右端の字は end",
      ),
    }),
  ])
  .meta({ id: "SvgShape" })

const svgFields = {
  width: positiveNumber,
  height: positiveNumber,
  shapes: z.array(svgShapeSchema).min(1),
  legend: omittable(svgToneLegendSchema, []),
}

/** 見比べの側の中身（`Compare` の側の見出しを除いた欄）。 */
export const compareSideSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("svg"), ...svgFields }),
    z.object({ kind: z.literal("mermaid"), source: z.string() }),
    z.object({ kind: z.literal("graph"), ...graphFields }),
    z.object({
      kind: z.literal("image"),
      path: partCardNote(z.string(), "撮った画像のファイル（絶対か cwd から）"),
      region: partCardNote(
        z
          .object({ left: z.number(), top: z.number(), width: z.number(), height: z.number() })
          .optional(),
        "変わった場所の枠（画像に対する%）",
      ),
    }),
    z.object({
      kind: z.literal("code"),
      language: partCardNote(z.string(), "言語名（diff にせず、その側の中身をそのまま書く）"),
      source: z.string(),
    }),
    z.object({ kind: z.literal("points"), points: z.array(inlineText).min(1) }),
  ])
  .meta({ id: "CompareSide" })

export const imageBlockSchema = z
  .object({
    kind: z.literal("image"),
    path: partCardNote(z.string(), "撮った画像のファイル（絶対か cwd から）"),
    caption: partCardNote(inlineText, "何が見えるかの1行。数と向きで主張を言う1文。評価語なし"),
    notes: partCardNote(
      omittable(z.array(inlineText), []),
      `画像のどこを見るか・何が変わったか。1項目1文で、場所の言葉（左上のバー・2行目のラベル）から書く。番号は書かない（並びの順に振って描く）`,
    ),
    fold,
    aside,
  })
  .describe(
    "手で確認した画面の画像1枚（何が見えたかを文で言い直さない。見る場所が2つ以上なら notes に並べる）。場面が2つ以上で幅と結果を並べるなら Shots。他の部品で描けない図（量の流れなど）は、別の道具で描いた図の PNG をこの部品で指定してよい（崩れたら文章と表にする）",
  )

export const shotsBlockSchema = z
  .object({
    kind: z.literal("shots"),
    title: inlineText,
    items: partCardNote(
      z
        .array(
          z.object({
            path: imageBlockSchema.shape.path,
            label: nonEmpty(z.string().trim()),
            width: partCardNote(positiveNumber, "撮った画面の幅（px の数）"),
            status: partCardNote(z.enum(REPORT_CELL_STATUSES), "ok は済み・warn は注意・ng は不可"),
          }),
        )
        .min(2)
        .max(8),
      "撮った場面の並び。書いた順に描く",
    ),
    fold,
    aside,
  })
  .describe(
    "撮影して確認した場面（2〜8）を場面の名前・幅・結果つきで並べる。1 場面なら Picture。前後の対があれば前後の対を主役の欄に置き、これは最初のセクションに置く",
  )

// 記録済みの呼び出しの1本の object は1件の並びとして読む
const samplesTargetSchema = z.preprocess(
  (target) => (isPlainObject(target) ? [target] : target),
  z.array(z.object({ value: z.number(), label: nonEmpty(z.string().trim()) })).max(2),
)

export const samplesBlockSchema = z
  .object({
    kind: z.literal("samples"),
    title: inlineText,
    values: partCardNote(z.array(z.number()).min(3).max(60), "1 回ごとの計測値。測った順に書く"),
    unit: nonEmpty(z.string().trim()),
    label: partCardNote(
      nonEmpty(z.string().trim()),
      "軸の名前。単位は unit に書き、描く側が括弧で添える",
    ),
    axis: partCardNote(
      omittable(z.enum(["value", "order"]), "value"),
      "点の並べ方。value は値の軸に積む。何回目が外れたかを見せたいときは order（横に測った順・縦に値）",
    ),
    target: partCardNote(
      omittable(samplesTargetSchema, []),
      "目標の線の並び（2本まで。例: 目標と前回）。label は線の名前だけで、値と単位は描く側が添える",
    ),
    better: partCardNote(
      omittable(z.enum(["up", "down", ""]), ""),
      "目標の線の1本目に対してよい向き（up は以上・down は以下がよい）。外れた点は描く側が塗る。省くと塗らない",
    ),
    fold,
    aside,
  })
  .describe(
    "同じ対象を繰り返し計測した値（3〜60）を点で並べ、描く側が計算した中央値と目標の線（2本まで）をオーバーレイする。既定は値の軸、axis が order なら測った順に並べて何回目が外れたかを見せる（21 件以上の分布の形は Plot、項目ごとの大きさと前後は Chart）",
  )

const taskGraphId = nonEmpty(z.string().trim())

export const taskGraphBlockSchema = z
  .object({
    kind: z.literal("taskGraph"),
    title: inlineText,
    tasks: partCardNote(
      z.array(taskGraphId).min(2).max(12),
      "登録したタスクの ID の並び。題・難しさ・状態は書かない（描く側がタスクの保存先から引く）",
    ),
    edges: partCardNote(
      omittable(z.array(z.tuple([taskGraphId, taskGraphId])), []),
      "依存の対 [前, 後] の並び。前が済むと後に着手できる。tasks にある ID だけを指す",
    ),
    fold,
    aside,
  })
  .superRefine(addTaskGraphIssues)
  .describe(
    "登録したタスクの依存と着手できるもの。書くのは ID と依存の対だけで、題と状態は描く側がタスクの保存先から引く。名前のつながりは Graph、属性を列で並べるなら Table",
  )

export type ReportTaskGraph = DeepReadonly<z.infer<typeof taskGraphBlockSchema>>

/** 重複した ID・並びに無い ID を指す対・自分自身への対・循環する依存を落とす。同じ対の重複は落とさない。 */
export function addTaskGraphIssues(
  block: { readonly tasks: readonly string[]; readonly edges: readonly TaskGraphEdge[] },
  context: z.core.$RefinementCtx,
): void {
  block.tasks.forEach((id, index) => {
    if (block.tasks.indexOf(id) !== index) {
      context.addIssue({
        code: "custom",
        message: `tasks の${String(index + 1)}件目の ID が前と重なる。ID は1回ずつ書く`,
        path: ["tasks", index],
      })
    }
  })
  const listed = new Set(block.tasks)
  block.edges.forEach(([before, after], index) => {
    const position = `edges の${String(index + 1)}件目の対`
    if (!listed.has(before) || !listed.has(after)) {
      context.addIssue({
        code: "custom",
        message: `${position}が tasks に無い ID を指す。tasks にある ID だけを書く`,
        path: ["edges", index],
      })
    }
    if (before === after) {
      context.addIssue({
        code: "custom",
        message: `${position}が自分自身を指す。前と後は別の ID にする`,
        path: ["edges", index],
      })
    }
  })
  if (taskGraphOrderOf(block.tasks, block.edges).kind === "cyclic") {
    context.addIssue({
      code: "custom",
      message:
        "edges の依存が輪になっている。前が済むと後に着手できる向きで、輪にならないように書く",
      path: ["edges"],
    })
  }
}

/**
 * mermaid の種類のうち、tsukumo が配る mermaid で描けると確かめたもの（`package.json` で版を固定しているのはこの実測のため）。
 * 挙げていない種類には構文が通らないものが混ざる。
 */
export const REPORT_MERMAID_KINDS = ["sequenceDiagram", "stateDiagram-v2"] as const

export const mermaidBlockSchema = z
  .object({
    kind: z.literal("mermaid"),
    title: partCardNote(omittable(inlineText, ""), "数と向きで主張を言う1文。評価語なし"),
    source: partCardNote(
      z.string(),
      `図のソース。種類は ${REPORT_MERMAID_KINDS.join(" / ")} の${String(REPORT_MERMAID_KINDS.length)}種だけ。` +
        "ラベルの引用符・バッククォートは #quot; / #96; と書く",
    ),
    fold,
    aside,
  })
  .describe(
    "時間の順（sequenceDiagram）・状態（stateDiagram-v2）の図。" +
      "graph で描けるものは graph で描き、これは graph で描けない時間の順だけに使用する。" +
      "主体が2つ以上あり、何が先に届くか・どちらが先に書き戻すかが要点（競合・追い越し・タイミング）なら sequenceDiagram。" +
      "状態遷移は graph で描き、stateDiagram-v2 は入れ子の状態・並行する状態のように graph で描けないときだけ。" +
      "「まず…次に…」の地の文で書かない。1枚に1つの話を同じ抽象度で。矢印は向きと動詞のラベル付き。交差は並びか分割で解く",
  )

export const graphBlockSchema = z
  .object({
    kind: z.literal("graph"),
    title: partCardNote(omittable(inlineText, ""), "数と向きで主張を言う1文。評価語なし"),
    ...graphFields,
    fold,
    aside,
  })
  .describe(
    "名前が3つ以上出てきて、その間を伝達・呼び出し・分岐でつなぐとき（一本道でもステップの名前が短ければ graph）。flowchart はこれで書く。" +
      "状態遷移もこれで書く（ボックスが状態、矢印のラベルが移る契機、最初の状態へは `(始点)` から）。" +
      "ワークフローのフェーズの流れ（実装・検証・レビュー・マージの順）はプログレスバーと「手順」の表示が描くので、これで描かない。" +
      "同じ2者の間を矢印が往復し、何が先に届くかが要点のときだけ mermaid の sequenceDiagram（どちらへ何が流れるかの内訳だけなら graph）。" +
      "原因を型ごとに分類する図（fishbone）と、層・包含の図は、囲みで型や層を言い、矢印は型や層の間をつなぐ分だけにする。つながらない対を並べるだけなら表。1枚に1つの話を同じ抽象度で。どの矢印にも向きと動詞のラベルを付ける。交差が出たらボックスの並びか図の分け方を変更する。群は囲みで言い色で言わない。分岐・合流・囲み・点線が無いボックス5個以下の一本道は、tsukumo がカードの連鎖で描く（書き手は書き方を変更しない）。主経路が6段以上の流れは、3〜5段ずつの群でフェーズに分けて書く（tsukumo が群ごとの帯に並べ、帯に群の名前を出す。群が無ければ帯は番号だけ）",
  )

export type ReportGraph = DeepReadonly<z.infer<z.ZodObject<typeof graphFields>>>

const REPORT_CHART_KINDS = [
  "bar",
  "line",
  "pie",
  "arrow",
  "slope",
  "span",
  "share",
  "funnel",
] as const

export const REPORT_CHART_TONES = ["ok", "warn", "ng", "info", "none"] as const

export type ReportChartTone = (typeof REPORT_CHART_TONES)[number]

/** `share` の行（`series`）の数の上限。 */
export const MAX_CHART_SHARE_ROWS = 8

const chartSeriesSchema = z.object({
  name: inlineText,
  values: z.array(z.number()).min(1),
})

/** `Chart` の `emphasis` に書ける名前。`line` は主語が系列なので、項目に加えて系列の名前も受ける。 */
export function chartEmphasisNames(chart: {
  readonly chartKind: string
  readonly labels: readonly string[]
  readonly seriesNames: readonly string[]
}): { readonly labels: readonly string[]; readonly series: readonly string[] } {
  return { labels: chart.labels, series: chart.chartKind === "line" ? chart.seriesNames : [] }
}

/**
 * `name` が指す名前を `names` の側の字で返す。数の桁区切りの `,` の有無だけが違う名前は同じと見る。
 * 同じ字の名前があれば、それを先に取る。
 */
export function matchedChartName(name: string, names: readonly string[]): string | undefined {
  if (names.includes(name)) return name
  const bare = withoutDigitSeparators(name)
  return names.find((candidate) => withoutDigitSeparators(candidate) === bare)
}

function withoutDigitSeparators(text: string): string {
  return text.replace(/(?<=\d),(?=\d{3}(?!\d))/gu, "")
}

export const chartBlockSchema = z
  .object({
    kind: z.literal("chart"),
    title: partCardNote(omittable(inlineText, ""), "数と向きで主張を言う1文。評価語なし"),
    chartKind: partCardNote(
      z.enum(REPORT_CHART_KINDS),
      `bar は棒・line は折れ線・pie は円（series の先頭だけを描く）。単位の違う指標は、目標を100とした比などに換算して1枚にまとめず、元の値のまま Stats（before・target）か Table の from/to のセルに書く。前後の差が主役なら arrow（項目ごとの前→後の矢印）、2時点の多項目は slope（項目ごとの2点の線）。arrow・slope は series を前と後の2つにし、labels を項目にする。フェーズの所要と重なりのように項目ごとの始まり〜終わりの区間は span（series は始まりと終わりの2つ、labels が項目。時刻の目盛り・延び・出来事が要るなら timeline）、全体に占める割合の内訳は share（100% の横棒。labels が部分の名前。series 1つが1行で name が行の名前。質問ごとの回答や前後の内訳は series を並べて比べる。${String(MAX_CHART_SHARE_ROWS)}行まで）、申し込みから利用までのように段階ごとに数が減る題材は funnel（labels が段階の順、series は1つで段階ごとに残った数。前の段から進んだ率は描く側が計算して横に並べるので、率の表や別のグラフを足さない。後の段が前の段より多くなる題材は bar）`,
    ),
    labels: inlineText.array().min(1),
    series: z.array(chartSeriesSchema).min(1),
    horizontal: omittable(z.boolean(), false),
    emphasis: partCardNote(
      omittable(inlineText.array(), []),
      "題の主語だけ。bar・pie・share・funnel は labels の一部、line は series の name を書くと差し色",
    ),
    estimated: partCardNote(
      inlineText.array().optional(),
      "line・bar だけ。計測していない見込み・推測の値の項目（labels の一部）。bar は斜線、line は破線になり、凡例に「見込み」が出る。項目名に「（推測）」と書いて補わない",
    ),
    references: partCardNote(
      z.array(z.object({ value: z.number(), label: inlineText })).optional(),
      "line・bar だけ。目標・上限の基準線（line と縦棒は水平の線で label は右端の名前、横棒は垂直の線で label は上端の名前）。目標を全部同じ値の2本目の series で書かず、ここに書く",
    ),
    annotations: partCardNote(
      z
        .array(
          z.object({
            label: inlineText,
            index: z.number().int().min(0),
            text: inlineText,
          }),
        )
        .optional(),
      "line・bar・share・arrow。目立たせる1点の注記（label は series の name、index は labels の 0 始まりの位置、text は一言。share は label が行・index が部分、arrow の矢じり側は後の系列の名前）",
    ),
    tones: partCardNote(
      z.enum(REPORT_CHART_TONES).array().optional(),
      "share と、系列が1つの bar だけ。labels と同じ長さで部分（bar は項目）ごとの状態の色。emphasis とは併せない",
    ),
    fold,
    aside,
  })
  .describe(
    "数の推移・割合。数が3つ以上で大小や傾きそのものを見せるとき（正確な値を読ませたいなら表）",
  )

const CHART_GRID_KINDS = ["bar", "line"] as const

export const MIN_CHART_GRID_PANELS = 2

export const MAX_CHART_GRID_PANELS = 6

export const chartGridBlockSchema = z
  .object({
    kind: z.literal("chartGrid"),
    title: partCardNote(omittable(inlineText, ""), "並びの題。数と向きで主張を言う1文。評価語なし"),
    chartKind: z.enum(CHART_GRID_KINDS),
    labels: partCardNote(inlineText.array().min(1), "全部の図に共通の項目"),
    panels: partCardNote(
      z.array(z.object({ heading: inlineText, series: z.array(chartSeriesSchema).min(1) })).min(1),
      `${String(MIN_CHART_GRID_PANELS)}〜${String(MAX_CHART_GRID_PANELS)}個。heading は図の小見出し。どの図も系列の name の組を揃え、values は labels と同じ数`,
    ),
    fold,
    aside,
  })
  .describe(
    "同じ物差しで計測した図を目盛りを統一して格子に並べる（観点ごとの前後・複数の対象の推移）。範囲・列の数・色は tsukumo が決定する",
  )

export const svgBlockSchema = z
  .object({
    kind: z.literal("svg"),
    title: omittable(inlineText, ""),
    ...svgFields,
    fold,
    aside,
  })
  .describe("位置・オーバーラップを座標で描く。つながりだけなら graph・mermaid")
