// 表（`table`）と対応表（`matrix`）の、全行から決まる値（列の揃え・数の棒・状態の列・凡例の並び・濃淡の段・合計）と、状態の印の表・札の色。
// Markdown に組む側と React の部品が、同じ決まりを読む。

import { sum } from "remeda"

import {
  type MatrixCell,
  REPORT_MATRIX_STATUSES,
  type TableCell,
  tableRowBest,
  tableRowCells,
} from "../../../../shared/report/report-block-comparison.ts"
import {
  REPORT_CELL_STATUSES,
  type ReportTone,
} from "../../../../shared/report/report-block-field.ts"
import type { LeafComponent } from "../../../../shared/report/report-block.ts"
import { plainInlineMarkdown } from "../../../../shared/report/report-inline-markdown.ts"
import { REPORT_STATUS_WORDS } from "../../../domain/report/report-status-word.ts"
import { isBeforeAfterPair } from "./before-after-pair.ts"
import { tableCellTexts } from "./table-view.ts"

type TableBlock = Extract<LeafComponent, { readonly kind: "table" }>
type MatrixBlock = Extract<LeafComponent, { readonly kind: "matrix" }>

type CellStatus = Extract<TableCell, { readonly status: string }>["status"]
export type MatrixStatus = (typeof REPORT_MATRIX_STATUSES)[number]

/** 対応表のセルの状態と補足（補足の無いセルは空文字）。 */
export function matrixCellOf(cell: MatrixCell): {
  readonly status: MatrixStatus
  readonly note: string
} {
  return typeof cell === "string" ? { status: cell, note: "" } : cell
}

type StatusMark = {
  readonly className: string
  readonly label: string
}

/** 表のセルの状態 → 印の class（記法の `cell-status-*`）・書き手の文字に関わらず付ける語。 */
export const CELL_STATUS_MARKS = {
  ok: { className: "cell-status-ok", label: REPORT_STATUS_WORDS.ok },
  warn: { className: "cell-status-warn", label: REPORT_STATUS_WORDS.warn },
  ng: { className: "cell-status-ng", label: REPORT_STATUS_WORDS.ng },
} as const satisfies Record<CellStatus, StatusMark>

/** 対応表の状態 → 印の class・読み上げと凡例の語。 */
export const MATRIX_MARKS = {
  ok: { className: "matrix-mark-ok", label: REPORT_STATUS_WORDS.ok },
  warn: { className: "matrix-mark-warn", label: REPORT_STATUS_WORDS.warn },
  ng: { className: "matrix-mark-ng", label: REPORT_STATUS_WORDS.ng },
  na: { className: "matrix-mark-na", label: REPORT_STATUS_WORDS.na },
} as const satisfies Record<MatrixStatus, StatusMark>

/** 値として読める数字（負号・桁区切り・小数点・末尾の % を許す）。棒・濃淡・合計・並べ替えに使う。 */
export const NUMERIC_CELL_PATTERN = /^-?\d[\d,]*(?:\.\d+)?%?$/

/**
 * 列の揃えで数とみなす字。`NUMERIC_CELL_PATTERN` に加え、頭の「約」「およそ」「〜」・`+`・通貨の記号（`$`・`¥`）と
 * 末尾の短い単位（`GiB`・`/時`）を持つ数。概数や、通貨・単位の違う値が混ざるので、値としては読まない。
 */
const ALIGNED_NUMBER_PATTERN =
  /^(?:(?:約|およそ|[〜～]) ?)?[+-]?[$¥]?\d[\d,]*(?:\.\d+)?(?:%|(?: ?\p{L}{1,3})?(?:\/\p{L}{1,3})?)$/u

export function isAlignedNumber(text: string): boolean {
  return ALIGNED_NUMBER_PATTERN.test(text)
}

const SHORT_CELL_MAX_CHARS = 8

/** 列が狭くても語の途中で割らないセルの字か。 */
export function isShortCellText(text: string): boolean {
  return [...text.trim()].length <= SHORT_CELL_MAX_CHARS
}

/** 変化のセルの前と後がどちらも短く、矢印の後ろで割らずに1行に置くか。 */
export function isShortChange(from: string, to: string): boolean {
  return isShortCellText(from) && isShortCellText(to)
}

/**
 * 列の最小幅の段。`long` は長い文のある列で、短い語の列より狭く潰さない。
 * `path` は長い inline code のパスの列で、`long` に加えてパスを語の途中（行番号の途中）で割らない。
 */
export type ColumnWidth = "fit" | "long" | "path"

const LONG_CELL_MIN_CHARS = 24

const SINGLE_CODE_SPAN_PATTERN = /^`[^`]+`$/

const EMPTY_CELL_PATTERN = /^[-—]?$/

/** `NUMERIC_CELL_PATTERN` に合う文字列を数値にする（桁区切りの `,` を除き、`%` は数値のまま読む）。 */
export function numericCellMagnitude(text: string): number {
  return Number.parseFloat(text.replaceAll(",", ""))
}

export type ColumnAlign = "left" | "right"

export type ColumnBar = { readonly kind: "none" } | { readonly kind: "bar"; readonly max: number }

const NO_BAR: ColumnBar = { kind: "none" }

/** `max` の値の棒の長さ（em）。列の幅に依らないので、列をまたいで長さを比べられる。 */
const BAR_FULL_EM = 5

/** これより短い棒は縦の筋に見えるので描かない（em）。 */
const BAR_MIN_EM = 0.75

/** セルの棒の長さ（em）。棒を描かない列と、短すぎる値は undefined。 */
export function barLengthOf(bar: ColumnBar, cell: string): number | undefined {
  if (bar.kind === "none") {
    return undefined
  }
  const length = Math.round((numericCellMagnitude(cell) / bar.max) * BAR_FULL_EM * 100) / 100
  return length < BAR_MIN_EM ? undefined : length
}

/**
 * 表を置く器が狭いときの形。`keep` は広いときと同じ、`tight` は表のまま余白を詰める、`records` は1行を1つのまとまりにして縦に並べる。
 * `slim` は最小の幅を外す列で、列の並びと同じ長さ。
 */
export type TableNarrow =
  | { readonly kind: "keep" }
  | { readonly kind: "tight"; readonly slim: readonly boolean[] }
  | { readonly kind: "records" }

/** 表の全行から決まる値。配列は列の並びと同じ長さ。 */
type TableLayout = {
  readonly aligns: readonly ColumnAlign[]
  readonly bars: readonly ColumnBar[]
  readonly widths: readonly ColumnWidth[]
  readonly narrow: TableNarrow
  /** その列に状態のセルが 1 つでもあるか。ある列の素の字は状態の無いセルとして包む。 */
  readonly statusColumns: readonly boolean[]
  /** 字の無い状態のセルがある状態。凡例の並びで、`REPORT_CELL_STATUSES` の順。字を持つセルは自分の語で読める。 */
  readonly legendStatuses: readonly CellStatus[]
  /** 凡例に描く色の項目。`legend` のうち表のどこかの `tag` が使う色だけを、書き手の順で。 */
  readonly legendTones: TableBlock["legend"]
  /** 最良の印を描くセルがあるか。あれば凡例に印の意味を添える。 */
  readonly legendBest: boolean
}

export function tableLayoutOf(
  table: Pick<TableBlock, "columns" | "rows" | "heat" | "legend">,
): TableLayout {
  const rows = table.rows.map(tableRowCells)
  const heat = tableHeatOf(table)
  const usedTones = new Set(
    rows.flat().flatMap((cell) => (isTagCell(cell) ? [tagToneOf(cell, table.legend)] : [])),
  )
  const barValues = table.columns.map((_, index) =>
    isHeatColumn(heat, index) ? [] : barMagnitudes(rows, index),
  )
  const aligns = table.columns.map((_, index) => columnAlign(rows, index))
  const widths = table.columns.map((_, index) => columnWidth(rows, index))
  return {
    aligns,
    bars: table.columns.map((_, index) =>
      isOrderColumn(rows, index) ? NO_BAR : columnBar(table.columns, barValues, index),
    ),
    widths,
    narrow: tableNarrowOf(rows, { aligns, widths, heat }),
    statusColumns: table.columns.map((_, index) =>
      rows.some((cells) => {
        const cell = cells[index]
        return cell !== undefined && isStatusCell(cell)
      }),
    ),
    legendStatuses: REPORT_CELL_STATUSES.filter((status) =>
      rows.some((cells) =>
        cells.some(
          (cell) => isStatusCell(cell) && cell.status === status && cell.text.trim() === "",
        ),
      ),
    ),
    legendTones: table.legend.filter(({ tone }) => usedTones.has(tone)),
    legendBest: table.rows.some((row) => {
      const best = tableRowBest(row)
      return best !== undefined && best < table.columns.length
    }),
  }
}

type TagCell = Extract<TableCell, { readonly tag: string }>

/** `tag` のセルの色。`tone` が凡例にあればその色、無ければ1色（`none`）。 */
export function tagToneOf(cell: TagCell, legend: TableBlock["legend"]): ReportTone | "none" {
  const { tone } = cell
  return tone !== undefined && legend.some((entry) => entry.tone === tone) ? tone : "none"
}

/** 対応表の格子に出た状態。凡例の並びで、`REPORT_MATRIX_STATUSES` の順。 */
export function matrixLegendStatuses(block: Pick<MatrixBlock, "rows">): readonly MatrixStatus[] {
  return REPORT_MATRIX_STATUSES.filter((status) =>
    block.rows.some(({ cells }) => cells.some((cell) => matrixCellOf(cell).status === status)),
  )
}

/** 濃淡の段の数。段 0 がいちばん薄い。 */
const HEAT_LEVEL_COUNT = 6

export type TableHeat =
  | { readonly kind: "none" }
  | { readonly kind: "heat"; readonly from: number; readonly to: number; readonly max: number }

/** `heat` の範囲と、範囲の全行のセルの最大値。 */
export function tableHeatOf(table: Pick<TableBlock, "rows" | "heat">): TableHeat {
  const { heat } = table
  if (heat === undefined) {
    return { kind: "none" }
  }
  const magnitudes = table.rows.flatMap((row) =>
    heatRange(tableRowCells(row), heat).map(heatMagnitude),
  )
  return { kind: "heat", from: heat.from, to: heat.to, max: Math.max(0, ...magnitudes) }
}

export function isHeatColumn(heat: TableHeat, index: number): boolean {
  return heat.kind === "heat" && index >= heat.from && index <= heat.to
}

/** セルの濃淡の段（0 から `HEAT_LEVEL_COUNT - 1`）。最大値を `HEAT_LEVEL_COUNT` 等分した帯で決める。 */
export function heatLevelOf(
  heat: Extract<TableHeat, { readonly kind: "heat" }>,
  cell: TableCell,
): number {
  if (heat.max <= 0) {
    return 0
  }
  const level = Math.floor((heatMagnitude(cell) / heat.max) * HEAT_LEVEL_COUNT)
  return Math.min(HEAT_LEVEL_COUNT - 1, level)
}

/** 範囲の最大値と等しいセルか（同じ値が複数あれば全部）。最大値が 0 のときはどれも当たらない。 */
export function isHeatPeak(
  heat: Extract<TableHeat, { readonly kind: "heat" }>,
  cell: TableCell,
): boolean {
  return heat.max > 0 && heatMagnitude(cell) === heat.max
}

export type TableTotals =
  | { readonly kind: "none" }
  | {
      readonly kind: "totals"
      /** 行ごとの、`heat` の範囲のセルの合計。行の並びと同じ長さ。 */
      readonly rows: readonly string[]
      /** `heat` の範囲の列ごとの合計。範囲の左から。 */
      readonly columns: readonly string[]
      readonly grand: string
    }

/**
 * `totals` と `heat` があるときの合計。渡した行だけを足す。
 * 小数の桁はセルのいちばん長い桁に、桁区切りはセルに 1 つでもあれば付ける。
 */
export function tableTotalsOf(table: Pick<TableBlock, "rows" | "heat" | "totals">): TableTotals {
  const { heat } = table
  if (heat === undefined || table.totals !== true) {
    return { kind: "none" }
  }
  const grid = table.rows.map((row) => heatRange(tableRowCells(row), heat))
  const texts = grid.flat().filter(isHeatCell)
  const digits = Math.max(0, ...texts.map(fractionDigits))
  const format = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: texts.some((text) => text.includes(",")),
  })
  const rowSums = grid.map((cells) => sum(cells.map(heatMagnitude)))
  const columnSums = Array.from({ length: heat.to - heat.from + 1 }, (_, offset) =>
    sum(grid.map((cells) => heatMagnitude(cells[offset] ?? "0"))),
  )
  return {
    kind: "totals",
    rows: rowSums.map((value) => format.format(value)),
    columns: columnSums.map((value) => format.format(value)),
    grand: format.format(sum(rowSums)),
  }
}

type HeatRange = NonNullable<TableBlock["heat"]>

function heatRange(cells: readonly TableCell[], heat: HeatRange): readonly TableCell[] {
  return cells.slice(heat.from, heat.to + 1)
}

/** 濃淡を塗れるセル: 0 以上の素の数。 */
function isHeatCell(cell: TableCell): cell is string {
  return typeof cell === "string" && NUMERIC_CELL_PATTERN.test(cell) && !cell.startsWith("-")
}

function heatMagnitude(cell: TableCell): number {
  return isHeatCell(cell) ? numericCellMagnitude(cell) : 0
}

function fractionDigits(text: string): number {
  return /\.(\d+)/.exec(text)?.[1]?.length ?? 0
}

function isStatusCell(cell: TableCell): cell is Extract<TableCell, { readonly status: string }> {
  return typeof cell !== "string" && "status" in cell
}

function isTagCell(cell: TableCell): cell is TagCell {
  return typeof cell !== "string" && "tag" in cell
}

type CellRows = readonly (readonly TableCell[])[]

/** 素の字と状態の字の見えている長さで段を決める。札と変化のセルは数えない。 */
function columnWidth(rows: CellRows, index: number): ColumnWidth {
  const texts = rows.flatMap((row) => {
    const cell = row[index]
    if (cell === undefined) {
      return []
    }
    if (typeof cell === "string") {
      return [cell.trim()]
    }
    return "status" in cell ? [cell.text.trim()] : []
  })
  if (!texts.some((text) => [...plainInlineMarkdown(text)].length >= LONG_CELL_MIN_CHARS)) {
    return "fit"
  }
  const paths =
    texts.every((text) => SINGLE_CODE_SPAN_PATTERN.test(text) || EMPTY_CELL_PATTERN.test(text)) &&
    texts.some((text) => text.includes("/"))
  return paths ? "path" : "long"
}

const RECORDS_MIN_LONG_COLUMNS = 2
const TIGHT_MIN_COLUMNS = 4

function tableNarrowOf(
  rows: CellRows,
  columns: Pick<TableLayout, "aligns" | "widths"> & { readonly heat: TableHeat },
): TableNarrow {
  const { aligns, widths, heat } = columns
  const longColumns = widths.filter((width) => width !== "fit").length
  if (heat.kind === "none" && longColumns >= RECORDS_MIN_LONG_COLUMNS) {
    return { kind: "records" }
  }
  if (heat.kind === "none" && (longColumns > 0 || widths.length < TIGHT_MIN_COLUMNS)) {
    return { kind: "keep" }
  }
  return {
    kind: "tight",
    slim: aligns.map(
      (align, index) =>
        align === "right" ||
        isHeatColumn(heat, index) ||
        rows.every((row) => tableCellTexts(row[index]).every(isShortCellText)),
    ),
  }
}

/**
 * 列の全セルが数（前と後がどちらも数の変化を含む）か空の印で、数が1つでもあれば右に揃える。それ以外は左。
 */
function columnAlign(rows: CellRows, index: number): ColumnAlign {
  const cells = rows.map((row) => row[index])
  const filled = cells.filter((cell) => !isEmptyCell(cell))
  return filled.length > 0 && filled.every((cell) => cell !== undefined && isNumericCell(cell))
    ? "right"
    : "left"
}

function isEmptyCell(cell?: TableCell): boolean {
  return typeof cell === "string" && EMPTY_CELL_PATTERN.test(cell)
}

function isNumericCell(cell: TableCell): boolean {
  if (typeof cell === "string") {
    return isAlignedNumber(cell)
  }
  return "from" in cell && isAlignedNumber(cell.from) && isAlignedNumber(cell.to)
}

/**
 * 棒の基準にできる列の値。列の全セルが値として読める数の文字列（通貨・単位・`from`/`to` の変化セルを含まない）・
 * 行が2つ以上・列に負の数が無いときだけで、ほかは空。
 */
function barMagnitudes(rows: CellRows, index: number): readonly number[] {
  const cells = rows.map((row) => row[index])
  if (
    rows.length < 2 ||
    !cells.every(
      (cell): cell is string => typeof cell === "string" && NUMERIC_CELL_PATTERN.test(cell),
    )
  ) {
    return []
  }
  const magnitudes = cells.map(numericCellMagnitude)
  return magnitudes.some((magnitude) => magnitude < 0) ? [] : magnitudes
}

/** 1から始まり1ずつ増える整数が上から並ぶ列か。量でなく順番なので、大きさを比べない。 */
function isOrderColumn(rows: CellRows, index: number): boolean {
  return rows.every((row, position) => row[index] === String(position + 1))
}

/**
 * 棒は0からの比で、基準は列の最大値。見出しが前後の対になる列どうしは、対の全体の最大値を共通の基準にする。
 * 全行が同じ値の列は比べるものが無いので描かない。
 */
function columnBar(
  columns: readonly string[],
  values: readonly (readonly number[])[],
  index: number,
): ColumnBar {
  const own = values[index] ?? []
  if (new Set(own).size < 2) {
    return NO_BAR
  }
  const paired = values.filter((_, other) =>
    isBeforeAfterPair(columns[index] ?? "", columns[other] ?? ""),
  )
  return { kind: "bar", max: Math.max(...own, ...paired.flat()) }
}
