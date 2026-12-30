// `Table`（表）を Markdown に戻さず直接描く。
// 列の揃え・数の棒・凡例・濃淡の段は全行から決め、札の色はセルの色の字と表の凡例から決める。

import clsx from "clsx"
import { Fragment, type ReactElement, type ReactNode } from "react"

import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  isEmphasisRow,
  type TableCell,
  tableRowBest,
  tableRowCells,
  tableRowDepth,
  tableRowDetail,
} from "../../../../shared/report/report-block-comparison.ts"
import {
  flatInline,
  plainInlineMarkdown,
} from "../../../../shared/report/report-inline-markdown.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { type TableSort, visibleTableTotals } from "../domain/a2ui-table-view.ts"
import {
  barLengthOf,
  CELL_STATUS_MARKS,
  type ColumnBar,
  heatLevelOf,
  isHeatColumn,
  isHeatPeak,
  isShortCellText,
  isShortChange,
  isAlignedNumber,
  type TableHeat,
  type TableTotals,
  tableHeatOf,
  tableLayoutOf,
  tagToneOf,
} from "../domain/table-layout.ts"
import { tableCellTexts } from "../domain/table-view.ts"
import {
  InlineCodeText,
  InlineMarkdown,
  tableLeafClassNames,
  tagToneClassName,
} from "../markdown.tsx"
import { reportExportMark } from "../report-export-copy.ts"
import {
  ColumnMarked,
  ColumnMarkedHead,
  type HeadSort,
  LeafTable,
  type LeafTableNarrow,
  type LeafTableRow,
} from "./leaf-table.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type TablePart = A2uiReportPart<"Table">

const NO_BAR: ColumnBar = { kind: "none" }

/** 見出しのボタンで並べ替える表の、今の並べ替えと列を押したときの手続き。 */
export type TableSorting = {
  readonly sort?: TableSort
  readonly onSort: (column: number) => void
}

export function TableLeaf(props: {
  readonly part: A2uiReportPart<"Table">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return <TableFigure part={part} value={value} rowOrder={part.rows.map((_, index) => index)} />
}

/**
 * `rowOrder` は見せる行の元の添字を見せる順に並べたもの。
 * 棒・揃え・凡例・濃淡の段は見せない行も含めた全行から決め、合計は見せる行だけを足す。
 */
export function TableFigure(props: {
  readonly part: TablePart
  readonly value: LeafValue
  readonly rowOrder: readonly number[]
  readonly sorting?: TableSorting
  /** 題の下の行の中央に置く子。 */
  readonly captionAside?: ReactNode
}): ReactElement {
  const { part, value, rowOrder, sorting, captionAside } = props
  const layout = tableLayoutOf(part)
  const heat = tableHeatOf(part)
  const totals = visibleTableTotals(part, rowOrder)
  const totalled = totals.kind === "totals"
  return (
    <FoldedLeafFrame
      value={value}
      title={part.title}
      fit
      fold={part.fold}
      swap={false}
      captionAside={captionAside}
    >
      {(layout.legendStatuses.length > 0 || layout.legendTones.length > 0 || layout.legendBest) && (
        <div className={tableLeafClassNames.tableStatusLegend}>
          {layout.legendStatuses.map((status) => {
            const { label } = CELL_STATUS_MARKS[status]
            return (
              <span
                key={status}
                className={tableLeafClassNames.tableStatusLegendItem}
                aria-hidden="true"
              >
                <StatusIcon status={status} label={label} />
                <span>{label}</span>
              </span>
            )
          })}
          {layout.legendTones.map(({ tone, label }) => (
            <span key={tone} className={tableLeafClassNames.tableStatusLegendItem}>
              <span
                className={clsx(
                  tableLeafClassNames.tag,
                  tableLeafClassNames.tableToneLegendSwatch,
                  tagToneClassName(tone),
                )}
                aria-hidden="true"
              />
              <InlineMarkdown text={label} />
            </span>
          ))}
          {layout.legendBest && (
            <span className={tableLeafClassNames.tableStatusLegendItem} aria-hidden="true">
              <span className={tableLeafClassNames.bestMark}>◆</span>
              <span>最良</span>
            </span>
          )}
        </div>
      )}
      <LeafTable
        head={
          totalled
            ? [...headCells(part, layout.aligns, sorting), TOTAL_LABEL]
            : headCells(part, layout.aligns, sorting)
        }
        headSorts={sorting === undefined ? undefined : headSortsOf(part, sorting, totalled)}
        aligns={totalled ? [...layout.aligns, "right"] : layout.aligns}
        foot={totals.kind === "totals" ? footRows(part.columns.length, heat, totals) : []}
        rows={bodyRows(part, { layout, heat, totals }, rowOrder)}
        narrow={drawnNarrowOf(part, layout, totalled)}
      />
      {heat.kind === "heat" && <HeatLegend part={part} heat={heat} />}
      {part.rest.trim() !== "" && (
        <div className={tableLeafClassNames.tableRest}>
          <InlineCodeText text={part.rest} />
        </div>
      )}
    </FoldedLeafFrame>
  )
}

function drawnNarrowOf(
  part: TablePart,
  layout: ReturnType<typeof tableLayoutOf>,
  totalled: boolean,
): LeafTableNarrow {
  const { narrow, aligns } = layout
  switch (narrow.kind) {
    case "keep":
      return narrow
    case "tight":
      return totalled ? { kind: "tight", slim: [...narrow.slim, true] } : narrow
    case "records":
      return {
        kind: "records",
        names: headCells(part, aligns),
        headingAdopted: part.emphasisColumn === 0,
      }
  }
}

/** 並べ替えの印は字の外側へはみ出させるので、右寄せの列は字の左、ほかは字の右に置く。 */
function headCells(
  part: TablePart,
  aligns: ReturnType<typeof tableLayoutOf>["aligns"],
  sorting?: TableSorting,
): readonly ReactNode[] {
  return part.columns.map((column, index) => {
    const label = (
      <CellContent cell={column} bar={NO_BAR} statusColumn={false} legend={part.legend} />
    )
    const direction = sorting?.sort?.column === index ? sorting.sort.direction : undefined
    return (
      <ColumnMarkedHead key={`${String(index)}:${column}`} marked={index === part.emphasisColumn}>
        {sorting === undefined ? (
          label
        ) : (
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            // 中身が部品なので `Button` は字を読めない。列の字を名前として渡す。
            ariaLabel={plainInlineMarkdown(column)}
            className={styles["table-sort-button"]}
            onClick={() => {
              sorting.onSort(index)
            }}
          >
            {label}
            <span
              aria-hidden="true"
              className={clsx(
                styles["table-sort-mark"],
                aligns[index] === "right" && styles["table-sort-mark-start"],
              )}
              {...(direction === undefined && reportExportMark.drop)}
            >
              <Text
                element="span"
                size="label"
                tone={direction === undefined ? "ink-quiet" : "inherit"}
                weight="inherit"
                className=""
              >
                {direction !== undefined && (direction === "asc" ? "▲" : "▼")}
              </Text>
            </span>
          </Button>
        )}
      </ColumnMarkedHead>
    )
  })
}

function headSortsOf(
  part: TablePart,
  sorting: TableSorting,
  totalled: boolean,
): readonly HeadSort[] {
  const sorts = part.columns.map((_, index): HeadSort => {
    if (sorting.sort?.column !== index) {
      return "none"
    }
    return sorting.sort.direction === "asc" ? "ascending" : "descending"
  })
  return totalled ? [...sorts, "none"] : sorts
}

const TOTAL_LABEL = "計"

/** 合計の行。`heat` の範囲の列に列の合計、1列目に「計」、最後に総計を置き、ほかの列は空ける。 */
function footRows(
  columnCount: number,
  heat: TableHeat,
  totals: Extract<TableTotals, { readonly kind: "totals" }>,
): readonly (readonly ReactNode[])[] {
  if (heat.kind !== "heat") {
    return []
  }
  const cells = Array.from({ length: columnCount }, (_, column) => {
    if (isHeatColumn(heat, column)) {
      return <TotalValue key={column} text={totals.columns[column - heat.from] ?? ""} />
    }
    return column === 0 ? TOTAL_LABEL : ""
  })
  return [[...cells, <TotalValue key="grand" text={totals.grand} />]]
}

function TotalValue(props: { readonly text: string }): ReactElement {
  return <span className={tableLeafClassNames.tableTotal}>{props.text}</span>
}

function HeatLegend(props: {
  readonly part: TablePart
  readonly heat: Extract<TableHeat, { readonly kind: "heat" }>
}): ReactElement {
  const { part, heat } = props
  const peak = part.rows
    .flatMap((row) => tableRowCells(row).slice(heat.from, heat.to + 1))
    .find((cell) => isHeatPeak(heat, cell))
  return (
    <div className={tableLeafClassNames.heatLegend}>
      <span>少</span>
      {tableLeafClassNames.heatLevels.map((className) => (
        <span
          key={className}
          className={clsx(tableLeafClassNames.heatLegendSwatch, className)}
          aria-hidden="true"
        />
      ))}
      <span>多{typeof peak === "string" && `（最大 ${peak} に枠）`}</span>
    </div>
  )
}

type FigureLayout = {
  readonly layout: ReturnType<typeof tableLayoutOf>
  readonly heat: TableHeat
  readonly totals: TableTotals
}

function bodyRows(
  part: TablePart,
  figure: FigureLayout,
  rowOrder: readonly number[],
): readonly LeafTableRow[] {
  const { layout, heat, totals } = figure
  return rowOrder.flatMap((index, position) => {
    const row = part.rows[index]
    if (row === undefined) {
      return []
    }
    const best = tableRowBest(row)
    const drawn = tableRowCells(row).map((cell, column) => {
      const content = (
        <CellContent
          cell={cell}
          bar={layout.bars[column] ?? NO_BAR}
          statusColumn={layout.statusColumns[column] === true}
          legend={part.legend}
          mark={
            column === best && (
              <span className={tableLeafClassNames.bestMark} role="img" aria-label="最良">
                ◆
              </span>
            )
          }
        />
      )
      const width = layout.widths[column] ?? "fit"
      return (
        <ColumnMarked
          key={`${String(column)}:${tableCellTexts(cell).join("|")}`}
          marked={column === part.emphasisColumn}
        >
          {heat.kind === "heat" && isHeatColumn(heat, column) ? (
            <span
              className={clsx(
                tableLeafClassNames.heatLevels[heatLevelOf(heat, cell)],
                isHeatPeak(heat, cell) && tableLeafClassNames.heatPeak,
              )}
            >
              {content}
            </span>
          ) : width === "fit" ? (
            content
          ) : (
            <span
              className={clsx(
                tableLeafClassNames.cellLong,
                width === "path" && tableLeafClassNames.cellPath,
              )}
            >
              {content}
            </span>
          )}
        </ColumnMarked>
      )
    })
    const cells =
      totals.kind === "totals"
        ? [...drawn, <TotalValue key="total" text={totals.rows[position] ?? ""} />]
        : drawn
    const [first, ...rest] = cells
    const detail = tableRowDetail(row)
    const firstCell = tableCellTexts(tableRowCells(row)[0]).join(" ")
    return [
      {
        key: String(index),
        depth: tableRowDepth(row),
        detail:
          detail === undefined
            ? undefined
            : {
                label: firstCell,
                content: <InlineMarkdown text={detail} />,
              },
        cells:
          isEmphasisRow(row) && first !== undefined
            ? [
                <Fragment key="emphasis">
                  <span className={tableLeafClassNames.rowEmphasisMark} aria-hidden="true" />
                  {first}
                </Fragment>,
                ...rest,
              ]
            : cells,
      },
    ]
  })
}

function CellContent(props: {
  readonly cell: TableCell
  readonly bar: ColumnBar
  readonly statusColumn: boolean
  readonly legend: TablePart["legend"]
  /** 値の直前に置く印。セルを包む要素の中に置き、値と同じ行に載せる。 */
  readonly mark?: ReactNode
}): ReactElement {
  const { cell, bar, statusColumn, legend, mark } = props
  if (typeof cell === "string") {
    if (statusColumn) {
      return (
        <span className={tableLeafClassNames.cellStatusNone}>
          {mark}
          <InlineMarkdown text={cell} />
        </span>
      )
    }
    const length = barLengthOf(bar, cell)
    return bar.kind === "bar" ? (
      <span className={tableLeafClassNames.cellNumeric}>
        {length !== undefined && (
          <span className={tableLeafClassNames.cellBar} style={{ width: `${String(length)}em` }} />
        )}
        <span className={tableLeafClassNames.cellNumericValue}>
          {mark}
          <InlineMarkdown text={cell} />
        </span>
      </span>
    ) : isShortCellText(cell) ? (
      <span className={tableLeafClassNames.cellShort}>
        {mark}
        <InlineMarkdown text={cell} />
      </span>
    ) : (
      <>
        {mark}
        <InlineMarkdown text={cell} />
      </>
    )
  }
  if ("from" in cell) {
    const change = (
      <>
        <span
          className={clsx(
            tableLeafClassNames.changeFrom,
            isShortCellText(cell.from) && tableLeafClassNames.cellShort,
          )}
        >
          <InlineMarkdown text={`${flatInline(cell.from)} →`} />
        </span>
        <span
          className={clsx(
            tableLeafClassNames.changeTo,
            isAlignedNumber(cell.from.trim()) &&
              isAlignedNumber(cell.to.trim()) &&
              tableLeafClassNames.changeToNumeric,
            isShortCellText(cell.to) && tableLeafClassNames.cellKeepWord,
          )}
        >
          <ChangeTo text={cell.to} />
        </span>
      </>
    )
    return (
      <>
        {mark}
        {isShortChange(cell.from, cell.to) ? (
          <span className={tableLeafClassNames.cellShort}>{change}</span>
        ) : (
          change
        )}
      </>
    )
  }
  if ("tag" in cell) {
    return (
      <>
        {mark}
        <span className={clsx(tableLeafClassNames.tag, tagToneClassName(tagToneOf(cell, legend)))}>
          <InlineMarkdown text={cell.tag} />
        </span>
      </>
    )
  }
  const statusMark = CELL_STATUS_MARKS[cell.status]
  const text = cell.text.trim()
  return (
    <span className={tableLeafClassNames.cellGlyph}>
      {mark}
      <span className={tableLeafClassNames.cellGlyphIcon}>
        <StatusIcon status={cell.status} label={statusMark.label} />
      </span>
      <span
        className={clsx(
          tableLeafClassNames.cellStatusText,
          isShortCellText(text) && tableLeafClassNames.cellShort,
        )}
      >
        <InlineMarkdown text={text === "" ? statusMark.label : text} />
      </span>
    </span>
  )
}

const MARKDOWN_SYNTAX = /[*_`~[\]<>&\\!|]/

/** 記法の無い字は「空白＋字」を1つの text ノードにする（割れると字の送りが半画素ずれる）。 */
function ChangeTo(props: { readonly text: string }): ReactElement {
  if (MARKDOWN_SYNTAX.test(props.text)) {
    return (
      <>
        {" "}
        <InlineMarkdown text={flatInline(props.text)} />
      </>
    )
  }
  return <>{` ${flatInline(props.text)}`}</>
}
