// `Matrix`（行×列の交点が状態の印の対応表）を Markdown に戻さず直接描く。

import type { ReactElement, ReactNode } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { Badge } from "../../../components/ui/badge/badge.tsx"
import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import {
  isShortCellText,
  MATRIX_MARKS,
  type MatrixStatus,
  matrixCellOf,
  matrixLegendStatuses,
} from "../domain/table-layout.ts"
import { InlineMarkdown, matrixLeafClassNames, tableLeafClassNames } from "../markdown.tsx"
import { ColumnMarked, LeafTable, type LeafTableRow } from "./leaf-table.tsx"
import styles from "./leaf.module.css"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

const EMPHASIS_BADGE = "おすすめ"

export function MatrixLeaf(props: {
  readonly part: A2uiReportPart<"Matrix">
  readonly value: LeafValue
}): ReactElement {
  const { part, value } = props
  return (
    <FoldedLeafFrame value={value} title={part.title} fit fold={part.fold} swap={false}>
      <div className={matrixLeafClassNames.matrix}>
        <LeafTable
          head={headCells(part)}
          aligns={["left", ...part.columns.map(() => "center" as const)]}
          rows={bodyRows(part)}
          foot={footRows(part)}
        />
        <div className={matrixLeafClassNames.matrixLegend}>
          {matrixLegendStatuses(part).map((status) => (
            <span key={status} className={matrixLeafClassNames.matrixLegendItem}>
              <MatrixMark status={status} note="" legend />
              {` ${MATRIX_MARKS[status].label}`}
            </span>
          ))}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

type MatrixPart = Extract<A2uiReportComponent, { readonly component: "Matrix" }>

function headCells(part: MatrixPart): readonly ReactNode[] {
  return [
    "",
    ...part.columns.map((column, index) => (
      <ColumnMarked key={`${String(index)}:${column}`} marked={index === part.emphasisColumn}>
        <InlineMarkdown text={column} />
        {index === part.emphasisColumn && (
          <Badge tone="accent" className={styles["matrix-emphasis-badge"]}>
            {EMPHASIS_BADGE}
          </Badge>
        )}
      </ColumnMarked>
    )),
  ]
}

function bodyRows(part: MatrixPart): readonly LeafTableRow[] {
  return part.rows.map((row, rowIndex) => ({
    key: `${String(rowIndex)}:${row.name}`,
    cells: [
      <span
        key="name"
        className={
          isShortCellText(row.name)
            ? tableLeafClassNames.cellShort
            : matrixLeafClassNames.matrixName
        }
      >
        <InlineMarkdown text={row.name} />
      </span>,
      ...row.cells.map((cell, index) => {
        const { status, note } = matrixCellOf(cell)
        return (
          <ColumnMarked key={`${String(index)}:${status}`} marked={index === part.emphasisColumn}>
            <MatrixMark status={status} note={note} legend={false} />
            {note !== "" && (
              <span className={matrixLeafClassNames.matrixNote} aria-hidden="true">
                {note}
              </span>
            )}
          </ColumnMarked>
        )
      }),
    ],
    detail: undefined,
    depth: 0,
  }))
}

function footRows(part: MatrixPart): readonly (readonly ReactNode[])[] {
  return (part.footer ?? []).map((row) => [
    <InlineMarkdown key="name" text={row.name} />,
    ...row.cells.map((cell, index) => (
      <ColumnMarked key={`${String(index)}:${cell}`} marked={index === part.emphasisColumn}>
        <InlineMarkdown text={cell} />
      </ColumnMarked>
    )),
  ])
}

/** 交点の印は状態の語（補足があれば括弧で添える）を読み上げの名前に持つ。凡例の印は飾りで隠す。 */
function MatrixMark(props: {
  readonly status: MatrixStatus
  readonly note: string
  readonly legend: boolean
}): ReactElement {
  const { label } = MATRIX_MARKS[props.status]
  return props.legend ? (
    <span aria-hidden="true">
      <StatusIcon status={props.status} label="" />
    </span>
  ) : (
    <StatusIcon
      status={props.status}
      label={props.note === "" ? label : `${label}（${props.note}）`}
    />
  )
}
