// 表と対応表を直接描く部品が共有する表の骨組み。
// 横スクロールの器・見出しの行・10 行で切る本体を、旧い Markdown の表と同じ要素で返す。

import clsx from "clsx"
import { type ReactElement, type ReactNode, useState } from "react"

import { Button } from "../../../components/ui/button/button.tsx"
import { DisclosureMark } from "../../../components/ui/disclosure/disclosure.tsx"
import {
  Table,
  TableCell,
  TableDetailRow,
  TableFoot,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "../../../components/ui/table/table.tsx"
import type { ColumnAlign, TableNarrow } from "../domain/table-layout.ts"
import { ExportDetailToggle, FoldedTableBody, tableLeafClassNames } from "../markdown.tsx"
import { useReportExportStatic } from "../report-export-static.ts"
import { useReportPrinting } from "../report-print-static.ts"
import { ChoiceBadge } from "./choice-badge.tsx"
import styles from "./leaf.module.css"

export type LeafTableAlign = ColumnAlign | "center"

export type LeafTableRow = {
  readonly key: string
  readonly cells: readonly ReactNode[]
  /** 行を押して開く詳しい中身。 */
  readonly detail?: LeafTableRowDetail
  /** 1列目の字下げの段（0 は寄せない）。 */
  readonly depth: number
}

/** `label` は開け閉めの押しボタンの名前に使う行の名前。 */
type LeafTableRowDetail = { readonly label: string; readonly content: ReactNode }

type LeafTableProps = {
  readonly head: readonly ReactNode[]
  readonly aligns: readonly LeafTableAlign[]
  readonly rows: readonly LeafTableRow[]
  /** 本体の 10 行の切りに入らない末尾の行（合計の行・値の行）。空なら `tfoot` を出さない。 */
  readonly foot: readonly (readonly ReactNode[])[]
  /** 見出しのセルごとの `aria-sort`。渡さないと付けない。 */
  readonly headSorts?: readonly HeadSort[]
  readonly narrow: LeafTableNarrow
}

/** `TableNarrow` の、描く列の並び（合計の列を含む）での形。 */
export type LeafTableNarrow =
  | Exclude<TableNarrow, { readonly kind: "records" }>
  | {
      readonly kind: "records"
      /** 値の左に置く列の名前。1列目は見出しになるので描かない。 */
      readonly names: readonly ReactNode[]
      /** 1列目が採った列か。 */
      readonly headingAdopted: boolean
    }

export type HeadSort = "ascending" | "descending" | "none"

/** 行が 0 件なら本体を出さない。 */
export function LeafTable(props: LeafTableProps): ReactElement {
  const alignOf = (index: number): LeafTableAlign => props.aligns[index] ?? "left"
  const { narrow } = props
  const spaced = props.rows.some((row) => row.detail !== undefined)
  return (
    <div
      className={clsx(
        tableLeafClassNames.tableScroll,
        tableLeafClassNames.tablePinned,
        narrow.kind === "tight" && [tableLeafClassNames.tableTight, styles["table-tight"]],
        narrow.kind === "records" && [tableLeafClassNames.tableRecords, styles["table-records"]],
      )}
    >
      <Table explicitRoles={narrow.kind === "records"}>
        <TableHead>
          <TableRow className="" header>
            {props.head.map((cell, index) => (
              <TableHeaderCell
                key={`head-${String(index)}`}
                align={alignOf(index)}
                sort={props.headSorts?.[index] ?? "unspecified"}
                hidden={false}
                scope="col"
                className={clsx(
                  narrow.kind === "tight" &&
                    narrow.slim[index] === true &&
                    tableLeafClassNames.tableSlim,
                )}
              >
                {index === 0 && spaced && (
                  <span className={styles["table-detail-spacer"]} aria-hidden="true" />
                )}
                {cell}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHead>
        {props.rows.length > 0 && (
          <FoldedTableBody
            ui
            bodyProps={{}}
            columnCount={Math.max(1, ...props.rows.map((row) => row.cells.length))}
          >
            {props.rows.map((row) => (
              <BodyRow key={row.key} row={row} alignOf={alignOf} narrow={narrow} spaced={spaced} />
            ))}
          </FoldedTableBody>
        )}
        {props.foot.length > 0 && (
          <TableFoot>
            {props.foot.map((cells, rowIndex) => (
              <TableRow key={`foot-${String(rowIndex)}`} className="" header={false}>
                {cells.map((cell, index) => (
                  <TableCell
                    key={`foot-${String(rowIndex)}-${String(index)}`}
                    align={alignOf(index)}
                    className=""
                    hidden={false}
                    span={1}
                  >
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableFoot>
        )}
      </Table>
    </div>
  )
}

/** 強調の列のセルは、地を塗る印を先頭に持つ。 */
export function ColumnMarked(props: {
  readonly marked: boolean
  readonly children: ReactNode
}): ReactElement {
  return (
    <>
      {props.marked && (
        <span className={tableLeafClassNames.columnEmphasisMark} aria-hidden="true" />
      )}
      {props.children}
    </>
  )
}

export function ColumnMarkedHead(props: {
  readonly marked: boolean
  readonly children: ReactNode
}): ReactElement {
  return (
    <ColumnMarked marked={props.marked}>
      {props.children}
      {props.marked && <AdoptBadge />}
    </ColumnMarked>
  )
}

function AdoptBadge(props: { readonly className?: string }): ReactElement {
  return (
    <span className={clsx(styles["column-adopt-badge"], props.className)}>
      <ChoiceBadge choice="adopt" />
    </span>
  )
}

/** 開け閉めの状態は行の部品が持つので、`row.key` は並べ替えで変わらない元の行の添字にする。 */
function BodyRow(props: {
  readonly row: LeafTableRow
  readonly alignOf: (index: number) => LeafTableAlign
  readonly narrow: LeafTableNarrow
  /** 表のどこかに詳しい中身のある行があるか。無い行の1列目を開閉の印の幅だけ寄せる。 */
  readonly spaced: boolean
}): ReactElement {
  const { row, alignOf, narrow, spaced } = props
  if (row.detail !== undefined) {
    return <DetailedRow row={row} detail={row.detail} alignOf={alignOf} narrow={narrow} />
  }
  return (
    <TableRow header={false} className="">
      <BodyCells
        row={row}
        alignOf={alignOf}
        narrow={narrow}
        lead={spaced && <span className={styles["table-detail-spacer"]} aria-hidden="true" />}
      />
    </TableRow>
  )
}

/** 1列目の先頭の押しボタンは、キーボードと読み上げのための開け閉めの口で、開閉の印もここに置く。 */
function DetailedRow(props: {
  readonly row: LeafTableRow
  readonly detail: LeafTableRowDetail
  readonly alignOf: (index: number) => LeafTableAlign
  readonly narrow: LeafTableNarrow
}): ReactElement {
  const { row, detail, alignOf, narrow } = props
  const [open, setOpen] = useState(false)
  const exporting = useReportExportStatic()
  const printing = useReportPrinting()
  const toggle = (): void => {
    setOpen(!open)
  }
  const toggleLabel = `${detail.label}の詳しい中身`
  const toggleButton = (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      ariaLabel={toggleLabel}
      disclosure={{ kind: "expander", expanded: open }}
      className={styles["table-detail-toggle"]}
      onClick={toggle}
    >
      <DisclosureMark open={open} />
    </Button>
  )
  const screenLead = printing ? (
    <span className={styles["table-detail-spacer"]} aria-hidden="true" />
  ) : (
    toggleButton
  )
  return (
    <>
      <TableRow
        header={false}
        className=""
        {...(!exporting && !printing && { opener: { open, onToggle: toggle } })}
      >
        <BodyCells
          row={row}
          alignOf={alignOf}
          narrow={narrow}
          lead={
            exporting ? (
              <ExportDetailToggle
                label={toggleLabel}
                checked={open}
                className={styles["table-detail-spacer"] ?? ""}
              />
            ) : (
              screenLead
            )
          }
        />
      </TableRow>
      {(open || exporting || printing) && (
        <TableDetailRow
          className={clsx(
            styles["table-detail-row"],
            tableLeafClassNames.tableDetailRow,
            exporting && "report-export-detail",
          )}
          cellClassName={styles["table-detail-cell"] ?? ""}
          span={Math.max(1, row.cells.length)}
        >
          {detail.content}
        </TableDetailRow>
      )}
    </>
  )
}

/** `lead` は1列目の先頭に置くもの（開閉の押しボタンか、その幅の空き）。 */
function BodyCells(props: {
  readonly row: LeafTableRow
  readonly alignOf: (index: number) => LeafTableAlign
  readonly narrow: LeafTableNarrow
  readonly lead: ReactNode
}): ReactElement {
  const { row, alignOf, narrow, lead } = props
  const contentOf = (cell: ReactNode, index: number): ReactNode => {
    if (index > 0) {
      return narrow.kind === "records" ? (
        <>
          <span className={tableLeafClassNames.recordName}>{narrow.names[index]}</span>
          <span className={tableLeafClassNames.recordValue}>{cell}</span>
        </>
      ) : (
        cell
      )
    }
    const heading = (
      <>
        {cell}
        {narrow.kind === "records" && narrow.headingAdopted && (
          <AdoptBadge className={tableLeafClassNames.recordAdopt} />
        )}
      </>
    )
    return lead === false ? (
      heading
    ) : (
      <span className={styles["table-lead"]}>
        {lead}
        <span>{heading}</span>
      </span>
    )
  }
  return (
    <>
      {row.cells.map((cell, index) => (
        <TableCell
          key={`${row.key}-${String(index)}`}
          align={alignOf(index)}
          hidden={false}
          span={1}
          className={
            index === 0 && row.depth > 0
              ? (tableLeafClassNames.tableDepths[row.depth - 1] ?? "")
              : ""
          }
        >
          {contentOf(cell, index)}
        </TableCell>
      ))}
    </>
  )
}
