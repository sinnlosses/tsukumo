// 図の検査の家族。違反の型・検出・差し戻し文を持つ。

import type { FigureForm } from "../../../../shared/report/figure-grammar.ts"
import {
  drawnLeaves,
  type ReportOutline,
  timelinesOfLeaves,
} from "../../../../shared/report/report-outline.ts"
import type { ReportBodyForm } from "../../../../shared/session/session-default.ts"
import type { ReportDraft } from "./draft.ts"
import {
  type GraphFault,
  graphFaultPositions,
  graphFaultsInLeaves,
  graphToneFaultsInLeaves,
  mermaidGraphNotationCount,
  svgFaultPositions,
  type SvgFault,
  svgFaultsInLeaves,
  svgToneFaultsInLeaves,
  toneFaultPositions,
  type ToneFault,
  unknownMermaidCount,
} from "./figure/diagram.ts"
import { type FigureEscapeFault, figureEscapeFaults, figureEscapeMessage } from "./figure/escape.ts"
import { undrawnPlotFormMessage, undrawnPlotForms } from "./figure/plot.ts"
import {
  type TimelineBlockFault,
  timelineFaultPositions,
  timelineFaults,
} from "./figure/timeline.ts"

export type FigureViolation =
  /** `mermaid` の塊に、規約が挙げる種類（`REPORT_MERMAID_KINDS`）の外の種類がある。 */
  | { readonly kind: "unknown-mermaid"; readonly count: number }
  /** `svg` の塊の図形が `width` × `height` の外に出る。`faults` は位置だけで、図形の中身は持たない。 */
  | {
      readonly kind: "broken-svg"
      readonly count: number
      readonly faults: readonly SvgFault[]
    }
  /** `svg` の塊の `rect` の `tone` が `legend` に無い。`faults` は位置と `tone` の名前だけ。 */
  | {
      readonly kind: "unlegended-svg-tone"
      readonly count: number
      readonly faults: readonly ToneFault[]
    }
  /** `graph` の塊の ` @a`〜` @e` の色の目印が `legend` に無い。`faults` は位置と `tone` の名前だけ。 */
  | {
      readonly kind: "unlegended-graph-tone"
      readonly count: number
      readonly faults: readonly ToneFault[]
    }
  /** `graph` の塊の `source` に読めない行がある。`faults` は位置だけで、書き手の行は持たない。 */
  | {
      readonly kind: "broken-graph"
      readonly count: number
      readonly faults: readonly GraphFault[]
    }
  /** `graph` の塊の `source` に mermaid の記法（`-->`・`-->|語|`・`id[名前]`）があり、読み替えて描いた。`count` は読み替えた行の数。 */
  | { readonly kind: "mermaid-graph-notation"; readonly count: number }
  /** `timeline` の塊の時刻が読めない・尺度が混ざる・昇順でない・終了が開始より前・`emphasis` が行に無い。`faults` は位置と理由だけで、行の名前と時刻の字は持たない。 */
  | {
      readonly kind: "broken-timeline"
      readonly count: number
      readonly faults: readonly TimelineBlockFault[]
    }
  /**
   * 図派の既定で主役の図が無いのに、本文に図にできる材料（表・手順・長い文・流れの部品）がある。`faults` は位置と材料の種類だけ。
   * `reportBodyForm` は差し戻し文の位置と図の置き場の言い方を選ぶ。
   */
  | {
      readonly kind: "figure-escape"
      readonly count: number
      readonly faults: readonly FigureEscapeFault[]
      readonly reportBodyForm: ReportBodyForm
    }
  /** `plot` の `form` の指定どおりに描けず、表か別の形になる。`forms` は指定された形の名前だけ。 */
  | {
      readonly kind: "undrawn-plot-form"
      readonly count: number
      readonly forms: readonly FigureForm[]
    }

/** 図の違反を、当てはまらないもの（`count` が 0）も含めて並べる。 */
export function detectFigureViolations(
  report: ReportDraft,
  outline: ReportOutline,
): readonly FigureViolation[] {
  const drawn = drawnLeaves(outline)
  const svgFaults = svgFaultsInLeaves(drawn)
  const svgToneFaults = svgToneFaultsInLeaves(drawn)
  const graphFaults = graphFaultsInLeaves(drawn)
  const graphToneFaults = graphToneFaultsInLeaves(drawn)
  const timelineFaultList = timelineFaults(timelinesOfLeaves(drawn))
  const escapeFaults = figureEscapeFaults(report, outline)
  const undrawnForms = undrawnPlotForms(drawn)

  return [
    { kind: "undrawn-plot-form", count: undrawnForms.length, forms: undrawnForms },
    { kind: "unknown-mermaid", count: unknownMermaidCount(drawn) },
    { kind: "broken-svg", count: svgFaults.length, faults: svgFaults },
    { kind: "unlegended-svg-tone", count: svgToneFaults.length, faults: svgToneFaults },
    { kind: "unlegended-graph-tone", count: graphToneFaults.length, faults: graphToneFaults },
    { kind: "broken-graph", count: graphFaults.length, faults: graphFaults },
    { kind: "mermaid-graph-notation", count: mermaidGraphNotationCount(drawn) },
    { kind: "broken-timeline", count: timelineFaultList.length, faults: timelineFaultList },
    {
      kind: "figure-escape",
      count: escapeFaults.length,
      faults: escapeFaults,
      reportBodyForm: report.reportBodyForm,
    },
  ]
}

const FIGURE_KINDS: ReadonlySet<string> = new Set<FigureViolation["kind"]>([
  "unknown-mermaid",
  "broken-svg",
  "unlegended-svg-tone",
  "unlegended-graph-tone",
  "broken-graph",
  "mermaid-graph-notation",
  "broken-timeline",
  "figure-escape",
  "undrawn-plot-form",
])

export function isFigureViolation(violation: {
  readonly kind: string
}): violation is FigureViolation {
  return FIGURE_KINDS.has(violation.kind)
}

/** 図の違反を、差し戻すときの1行の文面にする。 */
export function figureViolationMessage(violation: FigureViolation): string {
  switch (violation.kind) {
    case "unknown-mermaid":
      return `\`Mermaid\` の図に規約の2種（sequenceDiagram・stateDiagram-v2）の外の種類が${violation.count}個ある。flowchart は \`Graph\` で書き（矢印は \`->\`。\`-->\` は読めない）、それ以外の図は \`Table\`・\`ItemList\`・\`Svg\` で書く`
    case "broken-svg":
      return `\`Svg\` の図形が \`width\` × \`height\` の外に出ている（${svgFaultPositions(violation.faults)}）。幅の目安は 480〜640 で、図形の座標と大きさを 0〜\`width\`・0〜\`height\` の内側に収める`
    case "unlegended-svg-tone":
      return `\`Svg\` の \`rect\` の \`tone\` が \`legend\` に無い（${toneFaultPositions(violation.faults)}）。\`legend\` に \`tone\` と名前を追加する（色だけで意味を言わない）`
    case "unlegended-graph-tone":
      return `\`Graph\` の \` @a\`〜\` @e\` の色の目印が \`legend\` に無い（${toneFaultPositions(violation.faults)}）。\`legend\` に \`tone\` と名前を追加する（色だけで意味を言わない）`
    case "mermaid-graph-notation":
      return `\`Graph\` の \`source\` に mermaid の記法が${violation.count}行ある。\`-->\`・\`-->|語|\`・\`id[名前]\` は読み替えて描いた。矢印は \`A -> B: 語\` と書く`
    case "broken-graph":
      return `\`Graph\` の \`source\` に読めない行か、箱が1つも無い部品がある（${graphFaultPositions(violation.faults)}）。1行を \`A -> B: 語\` の形に直す（\`: 語\` は省略できる）。箱の別名は \`識別子: 表示名\` の1行で書き、識別子は矢印の端か囲みの中の箱に書いた名前にする（図には表示名が出る）。それ以外の箱の名前に \`:\` は書けない（時刻の \`02:00\` と、パスの直後の行番号 \`src/x.ts:77\` は書ける）。囲みは \`[群の名]\` 〜 \`[]\` で、内側を先に \`[]\` で閉じる入れ子は2階層まで（3階層以上と閉じ忘れは読めない）。囲みには自分の箱が1つ以上要る。箱は最初に出た群に入り、別の群の箱は矢印の端には書けるが箱だけの行では書けない。別の群の箱どうしの矢印だけなら囲みの外に書く。箱の説明は \`名前 | 一\\n二\` の \`\\n\` で区切って3行まで（空の行も不可）`
    case "broken-timeline":
      return `\`Timeline\` の時刻に誤りがある（${timelineFaultPositions(violation.faults)}）。時刻は HH:MM・ISO の日時・分の数のどれか1つに統一し（日をまたぐなら ISO）、同じ lane の行は start の昇順、extra は昇順、end は start より後、出来事は at の昇順にし、\`emphasis\` と \`after\` は行の \`name\` と同じ字にする（\`after\` で待つ行は1つに特定できる名前にし、循環させない）。\`uncertain.until\` は終了（\`extra\` があればその最後）より後にし、一点の行には書かない`
    case "figure-escape":
      return figureEscapeMessage(violation.faults, violation.reportBodyForm)
    case "undrawn-plot-form":
      return undrawnPlotFormMessage(violation.forms)
  }
}
