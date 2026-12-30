// 会話の画面の印刷の規則。
// 印刷では、読んでいるやり取りの最終レポート（紙）だけを明るい色で本文の高さのまま流し、紙が無い画面は案内の1行だけを出す。
// 選択子はどれも守り・紙・案内の行の前置きを通す。前置きの無い選択子は書き出しの写し（`reportExportCss`）に当たり、書き出した文書へ入る。
// 画面の `<style precedence>` は束ねた CSS より前に入るので、宣言は `!important` と詳細度で勝たせる。

import { reportPrintLightTokens, reportPrintRules } from "../../../shared/report/print-rule.ts"
import { printMark, printMarkSelector as selectorOf } from "./print-mark.ts"
import {
  PRINT_ONE_LINE_ATTRIBUTE,
  PRINT_PROBE_ATTRIBUTE,
  PRINT_PROBE_WIDTH_PX,
} from "./print-table-fit.ts"
import { reportExportMarkSelector, REPORT_EXPORT_VALUE_ATTRIBUTE } from "./report-export-copy.ts"

/** 描いていない図（見えていない・描いている途中・印刷が終わるまで描くのを待つ）の場所に、印刷でだけ出す注の1行。 */
const UNDRAWN_FIGURE_NOTE = "この図はまだ描いていない。画面で図まで送るか、印刷し直すと載る"

/** `MainView` が `<style href precedence>` で1回差す CSS。 */
export const CONVERSATION_PRINT_CSS = conversationPrintCss()

/** `<style>` の `href`（React が同じ CSS を1つに束ねる鍵）。 */
export const CONVERSATION_PRINT_STYLE_HREF = "tsukumo-conversation-print"

function conversationPrintCss(): string {
  const paper = selectorOf(printMark.paper)
  const head = selectorOf(printMark.head)
  const absent = selectorOf(printMark.absent)
  const withPaper = `:root:has(${paper})`
  const withoutPaper = `:root:has(${absent}):not(:has(${paper}))`
  const root = `:root:has(${paper}, ${absent})`
  // テーマの入れ物は自分で暗い `color-scheme` と色のトークンを宣言するので、根への指定は届かない。入れ物にも明るい側を置く。
  // `--color-on-warning` だけはテーマが固定の黒なので、明るい側の成功の地に載る字（白）に差し替える。
  return `@media print {
${root},
${root} [data-astryx-theme] {
${reportPrintLightTokens("important")}
--color-on-warning: var(--color-on-success) !important;
}
${isolationRules(paper, withPaper)}
${isolationRules(absent, withoutPaper)}
${withPaper} ${head} {
  display: flex !important;
  flex-wrap: wrap;
  gap: var(--stack-tight) var(--inline-group);
  margin: 0 0 var(--stack-section) !important;
  padding-block-end: var(--stack-block) !important;
  border-block-end: 1px solid var(--rule);
  font-size: var(--font-label);
  color: var(--ink-soft);
}
${withoutPaper} ${absent} {
  display: block !important;
  margin: 0 !important;
  color: var(--ink);
}
${paperRules(paper)}
}
${probeRules(paper)}`
}

/** 表が収まるかを測るあいだの紙の組み。印刷の前に画面で当てるので、`@media` の外に置く。 */
function probeRules(paper: string): string {
  const probe = `${paper}[${PRINT_PROBE_ATTRIBUTE}]`
  return `${paperRules(probe)}
${probe} {
  width: ${String(PRINT_PROBE_WIDTH_PX)}px !important;
  min-width: 0 !important;
  max-width: none !important;
}`
}

/**
 * 印刷の的（紙か案内の行）の外を落とし、的の祖先の位置・高さ・overflow・格子・封じ込め・寄せ・地・影・枠をほどく。
 * `container-type` を残すと高さを auto にした箱が 0 に解けて縦長の図の高さが 0 になり、`justify-self` を残すと声の帯が中央に縮む。
 */
function isolationRules(target: string, guard: string): string {
  const ancestor = `${guard} body *:has(${target})`
  return `${guard}, ${guard} body {
  height: auto !important;
  min-height: 0 !important;
  overflow: visible !important;
  background: none !important;
}
${ancestor} {
  display: block !important;
  position: static !important;
  inset: auto !important;
  width: auto !important;
  max-width: none !important;
  height: auto !important;
  min-height: 0 !important;
  max-height: none !important;
  overflow: visible !important;
  margin: 0 !important;
  padding: 0 !important;
  background: none !important;
  border: 0 !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  filter: none !important;
  transform: none !important;
  translate: none !important;
  justify-self: auto !important;
  contain: none !important;
  container-type: normal !important;
  content-visibility: visible !important;
  opacity: 1 !important;
}
${ancestor}::before,
${ancestor}::after {
  display: none !important;
}
${guard} body *:not(:has(${target})):not(${target}, ${target} *) {
  display: none !important;
}`
}

/** 紙の中: 共有の印刷の規則と、部品が描くときに付けた書き出しの印ごとの扱い。 */
function paperRules(paper: string): string {
  const head = selectorOf(printMark.head)
  const drop = reportExportMarkSelector("drop")
  const controls = reportExportMarkSelector("controls")
  const fold = reportExportMarkSelector("fold")
  const value = reportExportMarkSelector("value")
  const chart = reportExportMarkSelector("chart")
  const chartImage = selectorOf(printMark.chartImage)
  return `${reportPrintRules(paper)}
${paper} [role="figure"] {
  break-inside: avoid;
}
/* 欄外注の列は画面の広い幅のもの。用紙が広くても注記を本文の幅に置くため、器の名前から report-gutter を外す。 */
${paper} [class*="detail-block"] {
  container-name: report-body !important;
}
${paper} > :not(${head}) {
  background: none !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  padding: 0 !important;
}
${paper} ${drop},
${paper} ${controls} button,
${paper} ${controls} [role="tooltip"] {
  display: none !important;
}
${paper} ${fold} [hidden="until-found"] {
  content-visibility: visible !important;
  display: block !important;
  height: auto !important;
  overflow: visible !important;
}
${paper} ${fold} [aria-expanded] svg {
  display: none !important;
}
${paper} ${value} > * {
  display: none !important;
}
${paper} ${value}::before {
  content: attr(${REPORT_EXPORT_VALUE_ATTRIBUTE}) !important;
  display: block !important;
}
${chartRules(paper)}
${wideTableRules(paper)}
${paper} pre.mermaid-figure:not([data-processed]) {
  min-height: 0 !important;
  outline: 0 !important;
}
${paper} pre.mermaid-figure:not([data-processed])::before,
${paper} ${chart}:not(:has(${chartImage}[src]))::before {
  content: "${UNDRAWN_FIGURE_NOTE}" !important;
  display: block !important;
  color: var(--ink-quiet);
  font-size: var(--font-label);
  font-weight: normal;
}`
}

/**
 * 紙の表: 横に送れないので、器の切り抜きと手がかりを外し、セルを折り返して紙の幅に収める。
 * セルの中の下限の幅と1行固定も外し、棒は列の幅に収める。1列目のセルの下限の幅は画面の規則のまま残す。
 * 1行に留めても収まる表（`markOneLineTables` の印）は、数と短い語を1行に留めて長い文を先に折る。下限を外した数の列が1字の幅まで潰れるため。
 * 1列目の固定は外す。縦に並べた表は、押せない並べ替えのボタンの列を落とし、値の幅が表の列で決まらないので1行に留めない。
 */
function wideTableRules(paper: string): string {
  const scroll = `${paper} [class*="table-scroll"]`
  const cell = `${scroll} :is(th, td)`
  const pinned = `${paper} [class*="report-table-pinned"]`
  const records = `${paper} [class*="report-table-records"]`
  return `${cell} :is([class*="report-cell-long"], [class*="report-cell-numeric"], [class*="report-cell-status-text"], [class*="report-matrix-name"]) {
  min-width: 0 !important;
  min-inline-size: 0 !important;
}
${cell} :is([class*="report-keep"], [class*="report-matrix-note"], [class*="report-tag"]) {
  white-space: normal !important;
}
${cell} :is(a, code, [class*="report-cell-glyph"], [class*="report-matrix-name"], :has(> wbr)) {
  overflow-wrap: anywhere !important;
}
${cell} [class*="report-cell-bar"] {
  max-inline-size: 100% !important;
}
${scroll} {
  overflow: visible !important;
  animation: none !important;
  mask-image: none !important;
}
${scroll}::after {
  content: none !important;
}
${scroll} :is(th, td) {
  overflow-wrap: anywhere !important;
  white-space: normal !important;
}
${scroll} :is(th, td):not(:first-child) {
  min-width: 0 !important;
}
${scroll} [class*="report-cell-short"] {
  white-space: normal !important;
}
${scroll} table[${PRINT_ONE_LINE_ATTRIBUTE}] :is([class*="report-cell-numeric"], [class*="report-cell-short"], [class*="report-tag"]) {
  white-space: nowrap !important;
}
${pinned} tr > :first-child {
  position: static !important;
  animation: none !important;
  background-image: none !important;
}
@container report-body (width <= 30rem) {
  ${records} thead {
    display: none !important;
  }
  ${records} table[${PRINT_ONE_LINE_ATTRIBUTE}] :is([class*="report-cell-numeric"], [class*="report-cell-short"], [class*="report-tag"]) {
    white-space: normal !important;
  }
}`
}

/**
 * 紙の Chart: 画面の canvas（暗い配色で、画面の幅のまま）を落とし、描くときに持った明るい側の画を紙の幅に収めて出す。
 * 入れ物の高さは画面の Chart の高さなので、画の高さに任せる。
 */
function chartRules(paper: string): string {
  const chart = reportExportMarkSelector("chart")
  const chartImage = selectorOf(printMark.chartImage)
  return `${paper} ${chart} {
  height: auto !important;
}
${paper} ${chart} > canvas {
  display: none !important;
}
${paper} ${chartImage}[src] {
  display: block !important;
  max-width: 100% !important;
  height: auto !important;
}`
}
