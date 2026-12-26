// レポートの Markdown の描画一式（react-markdown・highlight.js など）を、初期読み込みの束から `import()` で外して読む口。
// 使い手はここの部品を使い、描画一式のモジュールを直接 import しない（直接 import すると一式が入口の束に戻る）。
//
// 読み終わるまでは高さを持たない空の器に `aria-busy="true"` を出す。
// 読めなかったときは本文を字のまま出し、`aria-busy` を出さない。

import type { ReactElement, Ref } from "react"

import type { ReportTone } from "../../../shared/report/report-block-field.ts"
import type {
  REPORT_DRAWN_MARK_NAMES,
  ReportFileMarkName,
} from "../../domain/report/report-notation.ts"
import type { TIMELINE_MARK_NAMES } from "../../domain/report/timeline-layout.ts"
import { deferredModule } from "../../stores/deferred-module.ts"
import { useCitationScope } from "./leaf/citation-list.tsx"
import { useTermNotesFor } from "./leaf/term-note-scope.tsx"
import styles from "./markdown.module.css"
import type { ChartTooltipControl } from "./renderer/chart-tooltip.ts"
import { CompareSwap, type SwapSettings, SwapSideContext } from "./renderer/compare-swap.tsx"
import { ExportDetailToggle } from "./renderer/export-toggle.tsx"
import type { FenceFigureLanguage } from "./renderer/fence-figure.tsx"
import {
  CaptionedFigure,
  FigureCaptionScope,
  useCaptionedScope,
  useCaptionRow,
} from "./renderer/figure-caption.tsx"
import { figureLegendMark } from "./renderer/figure-legend.ts"
import { ZoomableSvgFigure } from "./renderer/figure-zoom.tsx"
import { diffLines, sideLines, type SideLineDiff } from "./renderer/line-diff.ts"
import {
  FoldedList as LongBlockFoldedList,
  FoldedTableBody as LongBlockFoldedTableBody,
  type FoldedListProps,
  type FoldedTableBodyProps,
} from "./renderer/long-block-fold.tsx"
import type {
  CodeFenceProps,
  MarkdownProps,
  QuestionPreviewMarkdownProps,
} from "./renderer/markdown-renderer.tsx"
import { MermaidBlock } from "./renderer/mermaid-block.tsx"
import { NoteLabel as NoteLabelView } from "./renderer/note-label.tsx"
import { CodeSpan } from "./renderer/report-code.tsx"
import { ReportFold } from "./renderer/report-fold.tsx"
import { ImageGalleryContext, ReportImage, zoomableImageSrc } from "./renderer/report-image.tsx"
import notationStyles from "./renderer/report-notation.module.css"

const markdownRenderer = deferredModule(() => import("./renderer/markdown-renderer.tsx"))

/** レポート本文と質問の preview の入れ物の class 名。外の部品が自分の要素に重ねて付ける。 */
export const detailBlockClassName = notationStyles["detail-block"]

/** 塊を横に並べる・枠で包む容れ物の class 名。外の部品が自分の要素に付ける。 */
export const arrangedBlockClassNames = {
  row: notationStyles["report-block-row"],
  rowCell: notationStyles["report-block-row-cell"],
  grid: notationStyles["report-block-grid"],
  panel: notationStyles["report-block-panel"],
} as const

/** 内容部品を直接描く部品が題・番号・欄外注の外枠に付ける class 名（Markdown の `captioned`・`caption`・`with-gutter`・`gutter` などと同じ見た目）。 */
export const leafFrameClassNames = {
  captioned: notationStyles["report-captioned"],
  captionedFit: notationStyles["report-captioned-fit"],
  captionedTable: notationStyles["report-captioned-table"],
  caption: notationStyles["report-caption"],
  captionNumber: notationStyles["report-caption-number"],
  captionText: notationStyles["report-caption-text"],
  withGutter: notationStyles["report-with-gutter"],
  gutter: notationStyles["report-gutter"],
  gutterNote: notationStyles["report-gutter-note"],
  gutterNoteLabel: notationStyles["report-gutter-note-label"],
} as const

/** 内容部品を直接描く文字系の部品（一覧・主張）が付ける class 名（Markdown の `labeled-list`・`flow`・`cards`・`claims` などと同じ見た目）。 */
export const textLeafClassNames = {
  conclusion: notationStyles["report-conclusion"],
  conclusionLead: notationStyles["report-conclusion-lead"],
  conclusionFirst: notationStyles["report-conclusion-first"],
  conclusionRest: notationStyles["report-conclusion-rest"],
  cards: notationStyles["report-cards"],
  card: notationStyles["report-card"],
  claims: notationStyles["report-claims"],
  claim: notationStyles["report-claim"],
  claimCertainty: notationStyles["report-claim-certainty"],
  claimMark: notationStyles["report-claim-mark"],
  claimQuestion: notationStyles["report-claim-question"],
  claimText: notationStyles["report-claim-text"],
  claimSource: notationStyles["report-claim-source"],
  claimField: notationStyles["report-claim-field"],
} as const

/** 内容部品を直接描く注記・候補の部品が付ける class 名（Markdown の `note`・`options` などと同じ見た目）。 */
export const noteLeafClassNames = {
  note: notationStyles["report-note"],
  noteFavor: notationStyles["report-note-favor"],
  options: notationStyles["report-options"],
  option: notationStyles["report-option"],
  optionAdopt: notationStyles["report-option-adopt"],
  optionAdoptMark: notationStyles["report-option-adopt-mark"],
  optionReject: notationStyles["report-option-reject"],
  optionBody: notationStyles["report-option-body"],
  optionName: notationStyles["report-option-name"],
  optionReason: notationStyles["report-option-reason"],
} as const

/** 内容部品を直接描く表の部品が付ける class 名（Markdown の表・セルの印・凡例と同じ見た目）。 */
export const tableLeafClassNames = {
  tableScroll: notationStyles["table-scroll"],
  cellNumeric: notationStyles["report-cell-numeric"],
  cellBar: notationStyles["report-cell-bar"],
  cellNumericValue: notationStyles["report-cell-numeric-value"],
  cellGlyph: notationStyles["report-cell-glyph"],
  cellGlyphIcon: notationStyles["report-cell-glyph-icon"],
  cellStatusText: notationStyles["report-cell-status-text"],
  cellStatusNone: notationStyles["report-cell-status-none"],
  cellShort: notationStyles["report-cell-short"],
  cellKeepWord: notationStyles["report-cell-keep-word"],
  cellLong: notationStyles["report-cell-long"],
  cellPath: notationStyles["report-cell-path"],
  changeFrom: notationStyles["report-change-from"],
  changeTo: notationStyles["report-change-to"],
  changeToNumeric: notationStyles["report-change-to-numeric"],
  tag: notationStyles["report-tag"],
  rowEmphasisMark: notationStyles["report-row-emphasis-mark"],
  columnEmphasisMark: notationStyles["report-column-emphasis-mark"],
  bestMark: notationStyles["report-cell-best-mark"],
  heatLevels: [
    notationStyles["report-heat-0"],
    notationStyles["report-heat-1"],
    notationStyles["report-heat-2"],
    notationStyles["report-heat-3"],
    notationStyles["report-heat-4"],
    notationStyles["report-heat-5"],
  ],
  heatPeak: notationStyles["report-heat-peak"],
  heatLegend: notationStyles["report-heat-legend"],
  heatLegendSwatch: notationStyles["report-heat-legend-swatch"],
  tableTotal: notationStyles["report-table-total"],
  /** 段 1〜3 の順。段 0 の行は付けない。 */
  tableDepths: [
    notationStyles["report-table-depth-1"],
    notationStyles["report-table-depth-2"],
    notationStyles["report-table-depth-3"],
  ],
  tableRest: notationStyles["report-table-rest"],
  tableDetailRow: notationStyles["report-table-detail-row"],
  tableStatusLegend: notationStyles["report-table-status-legend"],
  tableStatusLegendItem: notationStyles["report-table-status-legend-item"],
  tableToneLegendSwatch: notationStyles["report-table-tone-legend-swatch"],
} as const

/** 内容部品を直接描く対応表の部品が付ける class 名（Markdown の `matrix`・`matrix-mark-*`・凡例と同じ見た目）。 */
export const matrixLeafClassNames = {
  matrix: notationStyles["report-matrix"],
  matrixLegend: notationStyles["report-matrix-legend"],
  matrixLegendItem: notationStyles["report-matrix-legend-item"],
  matrixNote: notationStyles["report-matrix-note"],
  matrixName: notationStyles["report-matrix-name"],
} as const

/** 内容部品を直接描く見比べの部品が付ける class 名（Markdown の `compare` と同じ見た目）。 */
export const compareLeafClassNames = {
  compare: notationStyles["report-compare"],
  compareSide: notationStyles["report-compare-side"],
  compareHeading: notationStyles["report-compare-heading"],
  codeLegend: notationStyles["report-compare-code-legend"],
  codeLegendItem: notationStyles["report-compare-code-legend-item"],
  codeLegendBefore: notationStyles["report-compare-code-legend-before"],
  codeLegendAfter: notationStyles["report-compare-code-legend-after"],
} as const

/** 内容部品を直接描く数の部品が付ける class 名（Markdown の `stats`・`stat` と同じ見た目）。 */
export const statsLeafClassNames = {
  stats: notationStyles["report-stats"],
  keyFigures: notationStyles["report-key-figures"],
  statsOf3: notationStyles["report-stats-of-3"],
  statsOf4: notationStyles["report-stats-of-4"],
  statsWide: notationStyles["report-stats-wide"],
  stat: notationStyles["report-stat"],
  statName: notationStyles["report-stat-name"],
  statValueRow: notationStyles["report-stat-value-row"],
  statFoot: notationStyles["report-stat-foot"],
  statBefore: notationStyles["report-stat-before"],
  statTrend: notationStyles["report-stat-trend"],
  statBetter: notationStyles["report-stat-better"],
  statWorse: notationStyles["report-stat-worse"],
  statTotal: notationStyles["report-stat-total"],
  statMeter: notationStyles["report-stat-meter"],
  statMeterFill: notationStyles["report-stat-meter-fill"],
  statTarget: notationStyles["report-stat-target"],
  statVerdict: notationStyles["report-stat-verdict"],
  statVerdictMet: notationStyles["report-stat-verdict-met"],
  statVerdictMissed: notationStyles["report-stat-verdict-missed"],
  statChange: notationStyles["report-stat-change"],
  statChangeBetter: notationStyles["report-stat-change-better"],
  statChangeWorse: notationStyles["report-stat-change-worse"],
  statMissed: notationStyles["report-stat-missed"],
} as const

const TAG_TONE_CLASS_NAMES = {
  a: notationStyles["report-tag-1"],
  b: notationStyles["report-tag-2"],
  c: notationStyles["report-tag-3"],
  d: notationStyles["report-tag-4"],
  e: notationStyles["report-tag-5"],
  none: notationStyles["report-tag-none"],
} as const satisfies Record<ReportTone | "none", string>

export function tagToneClassName(tone: ReportTone | "none"): string {
  return TAG_TONE_CLASS_NAMES[tone]
}

/** 図の内容部品が使う印の名前（Markdown の描画が同じ名前に当てる class と同じ見た目）。 */
type FigureMarkName =
  | "svg-figure"
  | "svg-legend"
  | "svg-legend-item"
  | "compare-figure"
  | "compare-figure-side"
  | "compare-label"
  | "compare-label-after"
  | "compare-arrow"
  | "compare-swap"
  | "compare-versus"
  | "image-notes"
  | "image-note-list"
  | "image-note-number"
  | "image-note-text"
  | (typeof TIMELINE_MARK_NAMES)[number]
  | "card-chain"
  | "card-chain-card"
  | "card-chain-name"
  | "card-chain-note"
  | "card-chain-tone"
  | `card-chain-tone-${"a" | "b" | "c" | "d" | "e"}`
  | "card-chain-added"
  | "card-chain-removed"
  | "card-chain-changed"
  | "card-chain-arrow"
  | "card-chain-edge"
  | "graph-legend"
  | "graph-legend-item"
  | "graph-legend-swatch"
  | "graph-legend-added"
  | "graph-legend-removed"
  | "graph-legend-changed"
  | "graph-legend-return"
  | `graph-legend-tone-${"a" | "b" | "c" | "d" | "e"}`
  | "graph-legend-shape"
  | `graph-legend-shape-${"round" | "box" | "decision" | "hexagon"}`
/** 図の内容部品の要素に付ける class 名。 */
export function figureClassName(name: FigureMarkName): string | undefined {
  return notationStyles[`report-${name}`]
}

/** 合図の行の部品が付ける class 名（検証結果の HTML の塊と同じ見た目）。 */
export function checksClassName(
  name: "status" | "verdict" | Extract<(typeof REPORT_DRAWN_MARK_NAMES)[number], `check${string}`>,
): string | undefined {
  return notationStyles[`report-${name}`]
}

/** フェーズごとの所要時間の部品が付ける class 名（所要時間の HTML の塊と同じ見た目）。 */
export function phaseTimesClassName(
  name: Extract<(typeof REPORT_DRAWN_MARK_NAMES)[number], `phase-${string}`>,
): string | undefined {
  return notationStyles[`report-${name}`]
}

/** 作業の記録の部品が付ける class 名。 */
export function workRecordClassName(
  name: Extract<(typeof REPORT_DRAWN_MARK_NAMES)[number], `work-record${string}`>,
): string | undefined {
  return notationStyles[`report-${name}`]
}

/** 変更したファイルの部品が付ける class 名。 */
export function filesClassName(name: ReportFileMarkName): string | undefined {
  return notationStyles[`report-${name}`]
}

export { figureLegendMark, ZoomableSvgFigure }

export {
  CompareSwap,
  ImageGalleryContext,
  ReportImage,
  type SwapSettings,
  SwapSideContext,
  zoomableImageSrc,
}

export { CaptionedFigure, FigureCaptionScope, useCaptionedScope, useCaptionRow }

export { CodeSpan }

export { ExportDetailToggle, ReportFold }

export { diffLines, sideLines, type SideLineDiff }

/**
 * mermaid のソースを図に描く。
 * フェンスから読んだ code は末尾に改行が付き、図の枠の高さの見積もりがその行を数えるので、同じ形にして渡す。
 */
export function MermaidFigure(props: {
  readonly source: string
  /** `Graph` の図（`MermaidBlock` の同名の prop）。 */
  readonly graph?: boolean
}): ReactElement {
  return (
    <MermaidBlock
      key={props.source}
      code={`${props.source.replace(/\n$/, "")}\n`}
      graph={props.graph === true}
    />
  )
}

/** `note` の種別のラベル。 */
export function NoteLabel(props: {
  readonly kindName: string
  readonly label: string
}): ReactElement {
  return <NoteLabelView kindName={props.kindName} label={props.label} />
}

/** 10 件を超える一覧を 10 件で切り、残りを「ほか n 件」を押すと出す。 */
export function FoldedList(props: FoldedListProps): ReactElement {
  return <LongBlockFoldedList {...props} />
}

/** 本体の行が 10 を超える表の `tbody`。残りは「ほか n 件」を押すと出す。 */
export function FoldedTableBody(props: FoldedTableBodyProps): ReactElement {
  return <LongBlockFoldedTableBody {...props} />
}

/** 描画一式を読み込む。何度呼んでも読み込みは1回で、済めば待っている部品が描き直る。 */
export const loadMarkdown = markdownRenderer.load

/** レポート1件分（または塊1つ）の Markdown。 */
export function Markdown(props: MarkdownProps): ReactElement {
  const state = markdownRenderer.useLoadState()
  switch (state.kind) {
    case "loading":
      return <PendingMarkdown />
    case "failed":
      return <PlainText text={props.text} />
    case "ready":
      return <state.module.Markdown text={props.text} />
  }
}

/** 図・グラフのフェンスの中身を描く。読み込み中は `aria-busy` の空の器、読めなかったときは中身を字のまま出す。 */
export function FigureFence(props: {
  readonly language: FenceFigureLanguage
  readonly spec: string
  readonly controlRef?: Ref<ChartTooltipControl>
}): ReactElement {
  const state = markdownRenderer.useLoadState()
  switch (state.kind) {
    case "loading":
      return <PendingMarkdown />
    case "failed":
      return <pre>{props.spec}</pre>
    case "ready":
      return (
        <state.module.FenceFigure
          language={props.language}
          spec={props.spec}
          controlRef={props.controlRef}
        />
      )
  }
}

/** `code` の塊（色付け・帯・写しボタン・印の行つき）。読み込み中は `aria-busy` の空の器、読めなかったときは原文を `pre` で出す。 */
export function CodeFence(props: CodeFenceProps): ReactElement {
  const state = markdownRenderer.useLoadState()
  switch (state.kind) {
    case "loading":
      return <PendingMarkdown />
    case "failed":
      return <pre>{props.source}</pre>
    case "ready":
      return <state.module.CodeFence {...props} />
  }
}

/** 1行の字の行内の記法（太字・inline code・リンク・`{{…}}`）。段落の `p` は付けない。読み込み中は空の `span` に `aria-busy` を出す。 */
export function InlineMarkdown(props: MarkdownProps): ReactElement {
  const state = markdownRenderer.useLoadState()
  const citations = useCitationScope()
  const termNotes = useTermNotesFor(props.text)
  switch (state.kind) {
    case "loading":
      return <PendingInline />
    case "failed":
      return <>{props.text}</>
    case "ready":
      return (
        <state.module.InlineMarkdown
          text={props.text}
          chartTerms={props.chartTerms}
          {...(citations.kind === "report" && { citations: citations.table })}
          {...(termNotes.size > 0 && { termNotes })}
        />
      )
  }
}

/** 1行の字の inline code だけを `code` にして描く（太字やリンクの記法は効かせない）。読み込み中は空の `span` に `aria-busy` を出す。 */
export function InlineCodeText(props: MarkdownProps): ReactElement {
  const state = markdownRenderer.useLoadState()
  switch (state.kind) {
    case "loading":
      return <PendingInline />
    case "failed":
      return <>{props.text}</>
    case "ready":
      return <state.module.InlineCodeText text={props.text} />
  }
}

/** 質問の選択肢の `preview` の Markdown。 */
export function QuestionPreviewMarkdown(props: QuestionPreviewMarkdownProps): ReactElement {
  const state = markdownRenderer.useLoadState()
  switch (state.kind) {
    case "loading":
      return <PendingMarkdown />
    case "failed":
      return <PlainText text={props.text} />
    case "ready":
      return (
        <state.module.QuestionPreviewMarkdown
          text={props.text}
          toolUseId={props.toolUseId}
          unshelved={props.unshelved}
        />
      )
  }
}

function PendingInline(): ReactElement {
  return <span aria-busy="true" />
}

function PendingMarkdown(): ReactElement {
  return <div aria-busy="true" />
}

function PlainText(props: { readonly text: string }): ReactElement {
  return <p className={styles["plain-text"]}>{props.text}</p>
}
