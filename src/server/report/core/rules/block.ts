// 塊の検査の家族。違反の型・検出を持つ。

import { sumBy, unique } from "remeda"

import { markFitsLines, sourceLineCount } from "../../../../shared/report/code-mark.ts"
import { MAX_LIST_ITEMS, MAX_TABLE_ROWS } from "../../../../shared/report/report-limit.ts"
import {
  drawnLeaves,
  type ReportOutline,
  type ReportOutlineLeaf,
  reportFigureOf,
  sectionLeaves,
} from "../../../../shared/report/report-outline.ts"
import type { CardsFault } from "./block/cards-fault.ts"
import { codeBlockMatchesFile } from "./block/code-match.ts"
import {
  badCardsIn,
  crowdedNoteCount,
  drawsShape,
  hasBadChartAnnotation,
  hasBadChartTones,
  hasBadRegion,
  hasShortSeries,
  hasTotalsWithoutHeat,
  hasUndrawnBranch,
  hasUndrawnSource,
  howToVerifyLackCount,
  isBadChartGrid,
  isRaggedChart,
  isRaggedTable,
  isSentenceTable,
  isVerdictOrdered,
  nestedFoldCount,
  tableToneFaultsInLeaves,
} from "./block/shape.ts"
import type { ReportDraft } from "./draft.ts"
import type { ToneFault } from "./figure/diagram.ts"

export type BlockViolation =
  /**
   * `note` が隣り合う、または見出しのある節の先頭にある。`count` は該当の `note` の数。
   * `tone` が `warn` / `ng` のものは数えない。
   */
  | { readonly kind: "crowded-notes"; readonly count: number }
  /** `fold` を持つ `markdown` の塊が `<details>` を含む、または `<details>` が入れ子になっている。`count` は塊の数。 */
  | { readonly kind: "nested-fold"; readonly count: number }
  /** 候補が採る → 検討 → 採らないの順に並んでいない `options` の塊がある。`count` は塊の数。 */
  | { readonly kind: "unordered-options"; readonly count: number }
  /** 行（`matrix` の `footer` の行を含む）のセルの数が `columns` と揃わない表がある。`count` は表の数。 */
  | { readonly kind: "ragged-table"; readonly count: number }
  /** `table` の `tag` のセルの `tone` が表の `legend` に無い。`faults` は位置と `tone` の名前だけで、札の字は持たない。 */
  | {
      readonly kind: "unlegended-table-tone"
      readonly count: number
      readonly faults: readonly ToneFault[]
    }
  /** `heat` の無い `table` に `totals` がある。`count` は表の数。 */
  | { readonly kind: "totals-without-heat"; readonly count: number }
  /** `flow` でない `list` の項目に `source` がある。`count` は塊の数。 */
  | { readonly kind: "source-without-flow"; readonly count: number }
  /** `flow` でない `list` の項目に `branch` がある。`count` は塊の数。 */
  | { readonly kind: "branch-without-flow"; readonly count: number }
  /** 行が上限を超えるのに `rest` が空の `table` がある。`count` は表の数。 */
  | { readonly kind: "long-table"; readonly count: number }
  /** 行が2つ以上で、ある列のセルの平均が全角 `SENTENCE_CELL_LENGTH` 字以上の `table` がある（インラインコードとリンクの URL は数えない）。`count` は表の数。 */
  | { readonly kind: "sentence-table"; readonly count: number }
  /** 項目が上限を超える `list` がある。`count` は塊の数。 */
  | { readonly kind: "long-list"; readonly count: number }
  /** `cards` の `list` の項目が 2〜4 の外、または `label` の空の項目がある。`faults` は塊の並びでの位置と項目数。 */
  | {
      readonly kind: "bad-cards"
      readonly count: number
      readonly faults: readonly CardsFault[]
    }
  /** `series` の `values` の数が `labels` と揃わない、`arrow`・`slope`・`span` の `series` が2つでない、`share` の `series` が上限を超える、または `funnel` の `series` が1つでないか後の段が前の段より多い `chart` の塊がある。`count` は塊の数。 */
  | { readonly kind: "ragged-chart"; readonly count: number }
  /** `panels` が 2〜6 の外、`values` の数が `labels` と揃わない系列がある、または `panels` の間で系列の `name` の組が違う `chartGrid` の塊がある。`count` は塊の数。 */
  | { readonly kind: "chart-grid-shape"; readonly count: number }
  /** `references` を `line` 以外に、`annotations` を `line`・`bar`・`share`・`arrow` 以外に付けた、または `annotations` の `label` が `series` に無いか `index` が `labels` の外の `chart` の塊がある。`count` は塊の数。 */
  | { readonly kind: "chart-annotation-range"; readonly count: number }
  /** `tones` を `share` と系列が1つの `bar` 以外に付けた、長さが `labels` と違う、または `emphasis` と併せた `chart` の塊がある。`count` は塊の数。 */
  | { readonly kind: "chart-tone-range"; readonly count: number }
  /** `stats` の項目の `series` が1〜2個のものがある塊がある。`count` は塊の数。 */
  | { readonly kind: "short-series"; readonly count: number }
  /** `path` を付けた `code` の塊が、そのファイルの中身と一致しない。`paths` は一致しなかった `path`（重複無し）。 */
  | { readonly kind: "code-mismatch"; readonly count: number; readonly paths: readonly string[] }
  /** `code` の塊の `marks` の `lines` が、読めない形かソースの行数の外にある。`count` はその塊の数。 */
  | { readonly kind: "code-marks-range"; readonly count: number }
  /** 見比べの画像の側の `region` が画像の外に出る、または幅か高さが 0 以下。`count` はその塊の数。 */
  | { readonly kind: "region-range"; readonly count: number }
  /** 確定でない `Claims` の項目・`CauseChain` の段で `howToVerify` が空（空白だけを含む）。`count` は該当の項目・段の数。 */
  | { readonly kind: "claim-without-how"; readonly count: number }
  /**
   * `figure` の `none` の理由が本文と合わない。
   * `no-shape` なのに `sections` に流れ・つながり・構造を描く塊（`list` の `flow`・前後の `compare`・`graph`・`mermaid`・`svg`）がある（`count` はその塊の数）か、
   * `short-answer` なのにセクションが2つ以上ある（`count` はそのセクションの数）。
   */
  | {
      readonly kind: "figure-contradiction"
      readonly count: number
      readonly reason: "no-shape" | "short-answer"
    }

/** 塊の違反を、当てはまらないもの（`count` が 0）も含めて並べる。 */
export function detectBlockViolations(
  report: ReportDraft,
  outline: ReportOutline,
): readonly BlockViolation[] {
  const leaves = sectionLeaves(outline)
  const drawn = drawnLeaves(outline)
  const badCards = badCardsIn(leaves)
  const tableToneFaults = tableToneFaultsInLeaves(drawn)
  const mismatchedCodeBlocks = leaves
    .filter(
      (leaf): leaf is Extract<ReportOutlineLeaf, { readonly component: "Code" }> =>
        leaf.component === "Code" && leaf.path.trim() !== "",
    )
    .filter((leaf) => {
      const content = report.fileContents.get(leaf.path)
      return content !== undefined && !codeBlockMatchesFile(leaf, content)
    })

  return [
    { kind: "crowded-notes", count: crowdedNoteCount(outline) },
    { kind: "nested-fold", count: nestedFoldCount(outline) },
    {
      kind: "unordered-options",
      count: leaves.filter((leaf) => leaf.component === "Options" && !isVerdictOrdered(leaf))
        .length,
    },
    { kind: "ragged-table", count: leaves.filter((leaf) => isRaggedTable(leaf)).length },
    { kind: "unlegended-table-tone", count: tableToneFaults.length, faults: tableToneFaults },
    { kind: "totals-without-heat", count: drawn.filter(hasTotalsWithoutHeat).length },
    { kind: "source-without-flow", count: drawn.filter(hasUndrawnSource).length },
    { kind: "branch-without-flow", count: drawn.filter(hasUndrawnBranch).length },
    {
      kind: "long-table",
      count: leaves.filter(
        (leaf) =>
          leaf.component === "Table" &&
          leaf.rows.length > MAX_TABLE_ROWS &&
          leaf.rest.trim() === "",
      ).length,
    },
    { kind: "sentence-table", count: leaves.filter((leaf) => isSentenceTable(leaf)).length },
    {
      kind: "long-list",
      count: leaves.filter(
        (leaf) => leaf.component === "ItemList" && leaf.items.length > MAX_LIST_ITEMS,
      ).length,
    },
    { kind: "bad-cards", count: badCards.length, faults: badCards },
    { kind: "ragged-chart", count: drawn.filter((leaf) => isRaggedChart(leaf)).length },
    { kind: "chart-grid-shape", count: drawn.filter((leaf) => isBadChartGrid(leaf)).length },
    {
      kind: "chart-annotation-range",
      count: drawn.filter((leaf) => hasBadChartAnnotation(leaf)).length,
    },
    { kind: "chart-tone-range", count: drawn.filter((leaf) => hasBadChartTones(leaf)).length },
    { kind: "short-series", count: drawn.filter((leaf) => hasShortSeries(leaf)).length },
    {
      kind: "code-mismatch",
      count: mismatchedCodeBlocks.length,
      paths: unique(mismatchedCodeBlocks.map((leaf) => leaf.path)),
    },
    {
      kind: "code-marks-range",
      count: leaves.filter(
        (leaf) =>
          leaf.component === "Code" &&
          leaf.marks.some((mark) => !markFitsLines(mark, sourceLineCount(leaf.source))),
      ).length,
    },
    { kind: "region-range", count: drawn.filter((leaf) => hasBadRegion(leaf)).length },
    { kind: "claim-without-how", count: sumBy(leaves, howToVerifyLackCount) },
    figureContradiction(report, outline),
  ]
}

const BLOCK_KINDS: ReadonlySet<string> = new Set<BlockViolation["kind"]>([
  "crowded-notes",
  "nested-fold",
  "unordered-options",
  "ragged-table",
  "unlegended-table-tone",
  "totals-without-heat",
  "source-without-flow",
  "branch-without-flow",
  "long-table",
  "sentence-table",
  "long-list",
  "bad-cards",
  "ragged-chart",
  "chart-grid-shape",
  "chart-annotation-range",
  "chart-tone-range",
  "short-series",
  "code-mismatch",
  "code-marks-range",
  "region-range",
  "claim-without-how",
  "figure-contradiction",
])

export function isBlockViolation(violation: {
  readonly kind: string
}): violation is BlockViolation {
  return BLOCK_KINDS.has(violation.kind)
}

function figureContradiction(
  report: ReportDraft,
  outline: ReportOutline,
): Extract<BlockViolation, { readonly kind: "figure-contradiction" }> {
  const figure = reportFigureOf(report.components)
  if (figure.kind === "none" && figure.reason === "no-shape") {
    return {
      kind: "figure-contradiction",
      count: sectionLeaves(outline).filter((leaf) => drawsShape(leaf)).length,
      reason: "no-shape",
    }
  }
  if (figure.kind === "none" && figure.reason === "short-answer") {
    return {
      kind: "figure-contradiction",
      count: outline.sections.length >= 2 ? outline.sections.length : 0,
      reason: "short-answer",
    }
  }
  return { kind: "figure-contradiction", count: 0, reason: "no-shape" }
}
