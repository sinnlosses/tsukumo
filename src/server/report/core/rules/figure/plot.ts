// `Plot` の `form` の指定のうち、指定どおりに描けないものの検出と差し戻し文。
// 描く形は描画側と同じ決定（`plotDrawingOf`）で決める。

import { CARDINALITY_BOUNDS, plotFormOf } from "../../../../../shared/report/figure-decision.ts"
import type { FigureForm, ReportPlot } from "../../../../../shared/report/figure-grammar.ts"
import { plotDrawingOf } from "../../../../../shared/report/plot-drawing.ts"
import {
  outlineLeafBlock,
  type ReportOutlineLeaf,
} from "../../../../../shared/report/report-outline.ts"

/** 指定どおりに描けなかった `form` を、部品の並びの順に並べる。書き手の自由文は持たない。 */
export function undrawnPlotForms(leaves: readonly ReportOutlineLeaf[]): readonly FigureForm[] {
  return leaves.flatMap((leaf) => {
    const block = leaf.component === "Plot" ? outlineLeafBlock(leaf) : undefined
    return block?.kind === "plot" && block.form !== "auto" && isUndrawn(block, block.form)
      ? [block.form]
      : []
  })
}

export function undrawnPlotFormMessage(forms: readonly FigureForm[]): string {
  const conditions = [...new Set(forms)].map((form) => `\`${form}\` は${DRAWABLE_CONDITIONS[form]}`)
  return `\`Plot\` の \`form\` の指定どおりに描けない部品が${forms.length}個ある（\`${forms.join("`・`")}\`）。\`form\` を省いて決定表に任せるか、描ける申告に直す（${conditions.join("。")}）`
}

/** 軸が1本の形で、名前や時間の列と量の列の数が合えば描ける条件。 */
const ONE_AXIS_COLUMNS = "N・O・T の列が合わせて1列と Q 1列以上（Q が 1列なら2行以上）"

/** `correlate` の Q 2列は決定表が散布と読むので、軸が1本の形には写せない。 */
const NOT_CORRELATE = "relation は `correlate` 以外"

/** 形ごとの描ける条件。満たした申告が差し戻されない十分条件を言う。 */
const DRAWABLE_CONDITIONS = {
  text: "`Plot` では描かないので `Paragraph` を使う",
  stats: "`Plot` では描かないので `Stats` を使う",
  graph: "`Plot` では描かないので `Graph` を使う",
  table: "どの申告でも描ける",
  bar: `${ONE_AXIS_COLUMNS}、${NOT_CORRELATE}`,
  line: `${ONE_AXIS_COLUMNS}、${NOT_CORRELATE}。その1列は O か T（\`change\` で Q 2列なら N も可）`,
  pie: `${ONE_AXIS_COLUMNS}、${String(CARDINALITY_BOUNDS.pieMax)}行以下`,
  numberLine: "Q 1列だけで2行以上",
  bullet: `N・O・T の列が合わせて1列と Q 2列、${NOT_CORRELATE}`,
  scatter: `\`correlate\` で Q 2列・${String(CARDINALITY_BOUNDS.correlateMin)}行以上、T の列は無く N・O の列は1列まで（外れ値があるなら名前の列として1列添える）`,
  histogram: "Q 1列で2行以上",
} as const satisfies Readonly<Record<FigureForm, string>>

/** `table` は必ず指定どおりになる。置いてはならない形と、表に落ちる形を描けないとする。 */
function isUndrawn(plot: ReportPlot, form: FigureForm): boolean {
  if (form === "table") return false
  return plotFormOf(plot, form, "chart").kind === "refused" || plotDrawingOf(plot).kind === "table"
}
