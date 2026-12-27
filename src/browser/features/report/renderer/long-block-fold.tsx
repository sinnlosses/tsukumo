// 長い表・一覧を FOLD_LIMIT 件で切り、残りは「ほか n 件」を押すと出す部品。
// 本文の Markdown は変えず、描く側だけで畳む（全文は押せば読める）。
//
// 表は `tbody` の上書き、一覧は `ul` / `ol` の上書きから使う。
// 項目の数え方は、描かれた子の要素（行・`li`）。要素と要素の間の改行の文字は数えない。

import clsx from "clsx"
import { Children, isValidElement, useRef, useState } from "react"
import type { JSX, ReactElement, ReactNode } from "react"
import { flushSync } from "react-dom"

import { Button } from "../../../components/ui/button/button.tsx"
import { TableCell, TableRow, TableRows } from "../../../components/ui/table/table.tsx"
import { tabbableIn } from "../../../utils/tab-order.ts"
import { useReportExportStatic } from "../report-export-static.ts"
import { useReportPrinting } from "../report-print-static.ts"
import { ExportMoreToggle } from "./export-toggle.tsx"
import styles from "./report-notation.module.css"

/** 切らずに全部出す件数の上限。これを超えたら、この件数で切る。 */
const FOLD_LIMIT = 10

export type FoldedTableBodyProps = {
  readonly bodyProps: JSX.IntrinsicElements["tbody"]
  /** 「ほか n 件」の行が横に渡る列数。 */
  readonly columnCount: number
  readonly children: ReactNode
  /** 直に描く内容部品の表（`ui/` の表の部品）の本体にするか。旧い Markdown の表は素の `tbody`。 */
  readonly ui?: boolean
}

/** 本体の行が FOLD_LIMIT を超える表の `tbody`。 */
export function FoldedTableBody(props: FoldedTableBodyProps): ReactElement {
  const { items, hiddenCount, expand } = useFoldedItems(props.children, (hidden, checked) =>
    props.ui === true ? (
      <TableRow key={EXPORT_MORE_KEY} className={exportMoreClassName()} header={false}>
        <TableCell align="left" className="" hidden={false} span={props.columnCount}>
          <ExportMoreToggle hiddenCount={hidden} checked={checked} />
        </TableCell>
      </TableRow>
    ) : (
      <tr key={EXPORT_MORE_KEY} className={exportMoreClassName()}>
        <td colSpan={props.columnCount}>
          <ExportMoreToggle hiddenCount={hidden} checked={checked} />
        </td>
      </tr>
    ),
  )
  if (props.ui === true) {
    return (
      <TableRows>
        {items}
        {hiddenCount > 0 && (
          <TableRow className={styles["report-fold-more"] ?? ""} header={false}>
            <TableCell align="left" className="" hidden={false} span={props.columnCount}>
              <MoreButton hiddenCount={hiddenCount} onClick={expand} />
            </TableCell>
          </TableRow>
        )}
      </TableRows>
    )
  }
  return (
    <tbody {...props.bodyProps}>
      {items}
      {hiddenCount > 0 && (
        <tr className={styles["report-fold-more"]}>
          <td colSpan={props.columnCount}>
            <MoreButton hiddenCount={hiddenCount} onClick={expand} />
          </td>
        </tr>
      )}
    </tbody>
  )
}

export type FoldedListProps = {
  /** 項目を受け取って `ul` / `ol` の器に入れる。 */
  readonly renderList: (items: ReactNode) => ReactElement
  readonly children: ReactNode
}

/** 項目が FOLD_LIMIT を超える一覧（`ul` / `ol`）。 */
export function FoldedList(props: FoldedListProps): ReactElement {
  const { items, hiddenCount, expand } = useFoldedItems(props.children, (hidden, checked) => (
    <li key={EXPORT_MORE_KEY} className={exportMoreClassName()}>
      <ExportMoreToggle hiddenCount={hidden} checked={checked} />
    </li>
  ))
  return props.renderList(
    <>
      {items}
      {hiddenCount > 0 && (
        <li className={styles["report-fold-more"]}>
          <MoreButton hiddenCount={hiddenCount} onClick={expand} />
        </li>
      )}
    </>,
  )
}

const EXPORT_MORE_KEY = "report-export-more"

/** 書き出した文書の「ほか n 件」の行の class。`report-export-more` は書き出した文書の基礎の CSS が選ぶ。 */
function exportMoreClassName(): string {
  return clsx(styles["report-fold-more"], "report-export-more")
}

/**
 * 項目の並び（`children`）を、上限で切った並びと「ほか n 件」の口に分ける。
 * 書き出し用の形を描くあいだは全部を並べ、上限の位置に `exportMore` の行を差し込む。
 * 並びを分けずに差し込むのは、項目の key を変えず、開いた詳しい中身の状態を保つため。
 */
function useFoldedItems(
  children: ReactNode,
  exportMore: (hiddenCount: number, expanded: boolean) => ReactElement,
): {
  readonly items: readonly ReactNode[]
  readonly hiddenCount: number
  readonly expand: () => void
} {
  const [expanded, setExpanded] = useState(false)
  const exporting = useReportExportStatic()
  const printing = useReportPrinting()
  const all = Children.toArray(children).filter((child) => isValidElement(child))
  const expand = (): void => {
    setExpanded(true)
  }
  if (all.length <= FOLD_LIMIT) {
    return { items: all, hiddenCount: 0, expand }
  }
  const hidden = all.length - FOLD_LIMIT
  if (exporting) {
    const more = exportMore(hidden, expanded)
    return {
      items: [...all.slice(0, FOLD_LIMIT), more, ...all.slice(FOLD_LIMIT)],
      hiddenCount: 0,
      expand,
    }
  }
  return expanded || printing
    ? { items: all, hiddenCount: 0, expand }
    : { items: all.slice(0, FOLD_LIMIT), hiddenCount: hidden, expand }
}

function MoreButton(props: {
  readonly hiddenCount: number
  readonly onClick: () => void
}): ReactElement {
  const anchor = useRef<HTMLSpanElement>(null)
  // 押すとこのボタンは行ごと消えるので、開いた最初の行へフォーカスを移す。移さないと body に落ちる。
  const expandAndFocus = (): void => {
    const previousRow = anchor.current?.closest("tr, li")?.previousElementSibling
    flushSync(props.onClick)
    focusRow(previousRow?.nextElementSibling ?? undefined)
  }
  return (
    <span ref={anchor}>
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={false}
        disclosure={{ kind: "none" }}
        className={styles["report-fold-more-button"]}
        onClick={expandAndFocus}
      >
        {`ほか ${props.hiddenCount} 件`}
      </Button>
    </span>
  )
}

/** 行の先頭の押せるものへ、無ければ行そのものへフォーカスを置く。 */
function focusRow(row?: Element): void {
  if (!(row instanceof HTMLElement)) {
    return
  }
  const control = tabbableIn(row)[0]
  if (control === undefined) {
    row.tabIndex = -1
    row.focus()
    return
  }
  control.focus()
}
