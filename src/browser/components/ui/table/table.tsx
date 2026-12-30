// 子を直に書く表の部品。中身は Astryx の `Table`・`TableHeader`・`TableBody`・`TableFooter`・
// `TableRow`・`TableHeaderCell`・`TableCell`。見た目に関わる props（密度・罫の形）と、開け閉めする行の見た目は部品の中で決める。
// 置き方（margin・字下げなど）は呼び出し側が `className` で渡す。

import {
  Table as AstryxTable,
  TableBody as AstryxTableBody,
  TableCell as AstryxTableCell,
  TableFooter as AstryxTableFooter,
  TableHeader as AstryxTableHeader,
  TableHeaderCell as AstryxTableHeaderCell,
  TableRow as AstryxTableRow,
} from "@astryxdesign/core/Table"
import clsx from "clsx"
import { createContext, type MouseEvent, type ReactElement, type ReactNode, use } from "react"

import styles from "./table.module.css"

export type TableAlign = "left" | "right" | "center"
export type TableSort = "ascending" | "descending" | "none" | "unspecified"

/** Astryx のセルは `max-width: 0` と `overflow: hidden` で列幅を表の幅の等分にするので、列幅を内容の幅にする。 */
const CELL_STYLE = { maxWidth: "none", overflow: "visible" } as const

const ALIGN_STYLE = {
  left: CELL_STYLE,
  right: { ...CELL_STYLE, textAlign: "right" },
  center: { ...CELL_STYLE, textAlign: "center" },
} as const satisfies Record<TableAlign, object>

/** 残りの列幅を取り、入りきらない字を末尾の「…」で切る（`max-width: 0` が無いと、折り返さない字の幅まで列が広がる）。 */
const TRUNCATE_STYLE = {
  width: "100%",
  maxWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

/** Astryx の Table は `width: 100%` で、内容の幅に縮む器の中では最小幅まで潰れるので、内容の幅にする。 */
const FIT_CONTENT = { width: "auto" } as const

const ExplicitRolesContext = createContext(false)

export type TableProps = {
  /**
   * 表・行・セルの `role` を属性で書くか。
   * CSS で `display` を変える表に渡す。変えた要素は、読み上げで表の要素として扱われなくなることがある。
   */
  readonly explicitRoles?: boolean
  readonly children: ReactNode
}

export function Table(props: TableProps): ReactElement {
  const { explicitRoles = false } = props
  return (
    <ExplicitRolesContext value={explicitRoles}>
      <AstryxTable
        density="compact"
        dividers="rows"
        scrollWrapper={PassThrough}
        style={FIT_CONTENT}
        role={explicitRoles ? "table" : undefined}
      >
        {props.children}
      </AstryxTable>
    </ExplicitRolesContext>
  )
}

export type TableSectionProps = {
  readonly children: ReactNode
}

export function TableHead(props: TableSectionProps): ReactElement {
  return <AstryxTableHeader role={useExplicitRole("rowgroup")}>{props.children}</AstryxTableHeader>
}

export function TableRows(props: TableSectionProps): ReactElement {
  return <AstryxTableBody role={useExplicitRole("rowgroup")}>{props.children}</AstryxTableBody>
}

export function TableFoot(props: TableSectionProps): ReactElement {
  return <AstryxTableFooter role={useExplicitRole("rowgroup")}>{props.children}</AstryxTableFooter>
}

export type TableRowProps = {
  readonly className: string
  /** 先頭の行（見出しの行）か。 */
  readonly header: boolean
  /**
   * 押すと開け閉めする行の、開いているかと切り替え。行のどこを押しても切り替わる。
   * キーボードと読み上げの口（`aria-expanded` の押しボタンと開閉の印）は、呼び出し側が行の中に置く。
   */
  readonly opener?: { readonly open: boolean; readonly onToggle: () => void }
  readonly children: ReactNode
}

export function TableRow(props: TableRowProps): ReactElement {
  const { opener } = props
  const className = clsx(
    props.className,
    opener !== undefined && styles["opener"],
    opener?.open === true && styles["open"],
  )
  return (
    <AstryxTableRow
      role={useExplicitRole("row")}
      isHeaderRow={props.header}
      className={className === "" ? undefined : className}
      onClick={
        opener === undefined
          ? undefined
          : (event) => {
              if (isRowOwnClick(event)) {
                opener.onToggle()
              }
            }
      }
    >
      {props.children}
    </AstryxTableRow>
  )
}

export type TableDetailRowProps = {
  /** 行の印（数えるときに見分ける class など）。 */
  readonly className: string
  /** セルの字の組みと字下げ。 */
  readonly cellClassName: string
  /** 通す列の数。 */
  readonly span: number
  readonly children: ReactNode
}

/**
 * 開け閉めする行（`TableRow` の `opener`）の直下に、全列を通して出す中身の行。
 * 開いた行と同じ地の1つの塊に見せる。中身は列の幅の計算に加わらず、開いても列が動かない。
 */
export function TableDetailRow(props: TableDetailRowProps): ReactElement {
  return (
    <AstryxTableRow
      role={useExplicitRole("row")}
      className={clsx(styles["detail-row"], props.className)}
    >
      <AstryxTableCell
        role={useExplicitRole("cell")}
        style={CELL_STYLE}
        className={clsx(styles["detail-cell"], props.cellClassName)}
        colSpan={props.span === 1 ? undefined : props.span}
      >
        <div className={styles["detail-panel"]}>{props.children}</div>
      </AstryxTableCell>
    </AstryxTableRow>
  )
}

export type TableHeaderCellProps = {
  readonly align: TableAlign
  readonly sort: TableSort
  /** 支援技術に見せない空の列か。 */
  readonly hidden: boolean
  /** 列の見出しなら col、行の頭（tbody の先頭の名前）なら row。 */
  readonly scope: "col" | "row"
  /**
   * 渡すと中身を1行に収め、入りきらない分は「…」で切って、この全文を `title` で出す。
   * この列が表の残りの幅を取るので、渡すのは表の幅が器で決まるときだけ。
   */
  readonly fullText?: string
  readonly className?: string
  readonly children: ReactNode
}

export function TableHeaderCell(props: TableHeaderCellProps): ReactElement {
  const className = clsx(props.scope === "row" && styles["row-header"], props.className)
  return (
    <AstryxTableHeaderCell
      role={useExplicitRole(props.scope === "col" ? "columnheader" : "rowheader")}
      scope={props.scope}
      style={
        props.fullText === undefined
          ? ALIGN_STYLE[props.align]
          : { ...ALIGN_STYLE[props.align], ...TRUNCATE_STYLE }
      }
      className={className === "" ? undefined : className}
      aria-sort={props.sort === "unspecified" ? undefined : props.sort}
      aria-hidden={props.hidden ? true : undefined}
    >
      {props.fullText === undefined ? (
        props.children
      ) : (
        // Astryx のセルは `title` を型で受けないので、中の字に付ける。
        <span title={props.fullText}>{props.children}</span>
      )}
    </AstryxTableHeaderCell>
  )
}

export type TableCellProps = {
  readonly align: TableAlign
  readonly className: string
  /** 支援技術に見せない空の列か。 */
  readonly hidden: boolean
  /** 横に渡る列数。渡らないなら 1。 */
  readonly span: number
  readonly children: ReactNode
}

export function TableCell(props: TableCellProps): ReactElement {
  return (
    <AstryxTableCell
      role={useExplicitRole("cell")}
      style={ALIGN_STYLE[props.align]}
      className={props.className === "" ? undefined : props.className}
      aria-hidden={props.hidden ? true : undefined}
      colSpan={props.span === 1 ? undefined : props.span}
    >
      {props.children}
    </AstryxTableCell>
  )
}

function useExplicitRole(role: string): string | undefined {
  return use(ExplicitRolesContext) ? role : undefined
}

/** Astryx の横スクロールの器（名前つきの group）は出さない。横に転がす器は呼び出し側が持つ。 */
function PassThrough(props: { readonly children: ReactNode }): ReactElement {
  return <>{props.children}</>
}

/**
 * 行の中の押せるもの（開閉の押しボタン・リンク）は自分の操作を持つので、行の開け閉めにしない。
 * 字を選び終えたときの click も、選んだ字を残すために開け閉めにしない。
 * セルの子が portal で行の DOM の外に描いたもの（パスの浮きなど）の click も、React の木を伝って届くが行の押下ではない。
 */
function isRowOwnClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  const { target, currentTarget } = event
  const insideRow = target instanceof Node && currentTarget.contains(target)
  const fromControl = target instanceof Element && target.closest(ROW_CONTROLS) !== null
  const selecting = currentTarget.ownerDocument.getSelection()?.isCollapsed === false
  return insideRow && !fromControl && !selecting
}

const ROW_CONTROLS = "a, button, input, select, textarea, summary, [role='button']"
