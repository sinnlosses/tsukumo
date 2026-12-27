// 紙の表のうち、数と短い語を1行に留めても紙に収まる表に印を付ける。
// CSS は中身が収まるかを判定できないので、紙の幅の組みを画面に一瞬だけ当てて測る。

/** 紙の組みを当てて測るあいだだけ、紙に付ける印。 */
export const PRINT_PROBE_ATTRIBUTE = "data-print-probe"

/** 数と短い語を1行に留める表の印。 */
export const PRINT_ONE_LINE_ATTRIBUTE = "data-print-one-line"

/** 測るときの紙の幅。A4 縦・既定の余白の本文の幅。広い紙に収まるものを折るほうへ倒すので、狭めに取る。 */
export const PRINT_PROBE_WIDTH_PX = 718

/** 1行に留めたとき、長い文の列に残す幅の下限（字数）。 */
const LONG_CELL_MIN_EM = 8

/** 紙の中の表を測り、印を付け直す。戻るまでに同期で済み、画面には描かれない。 */
export function markOneLineTables(paper: Element): void {
  paper.setAttribute(PRINT_PROBE_ATTRIBUTE, "")
  for (const table of paper.querySelectorAll<HTMLTableElement>('[class*="table-scroll"] table')) {
    table.removeAttribute(PRINT_ONE_LINE_ATTRIBUTE)
    // 折り返した表は器に収まる。中身が余れば最大の幅は折り返しの有無で変わらないので、広がらなければ収まっている。
    const wrappedWidth = table.offsetWidth
    table.setAttribute(PRINT_ONE_LINE_ATTRIBUTE, "")
    const fits = table.offsetWidth <= wrappedWidth && keepsLongCells(table)
    table.toggleAttribute(PRINT_ONE_LINE_ATTRIBUTE, fits)
  }
  paper.removeAttribute(PRINT_PROBE_ATTRIBUTE)
}

function keepsLongCells(table: HTMLTableElement): boolean {
  return [...table.querySelectorAll<HTMLElement>('[class*="report-cell-long"]')].every(
    (cell) =>
      cell.offsetWidth >= LONG_CELL_MIN_EM * Number.parseFloat(getComputedStyle(cell).fontSize),
  )
}
