// 開始と終了の印のコメントに挟まれた範囲を書き直す純粋関数と、その範囲の Markdown の表を読む・書き直す純粋関数。

export type MarkedTable = {
  readonly start: string
  readonly end: string
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

/** 文書の印に挟まれた表の、いま書かれている行のセル。印が無ければ空。 */
export function readMarkedRows(
  text: string,
  table: Pick<MarkedTable, "start" | "end">,
): readonly (readonly string[])[] {
  const start = text.indexOf(table.start)
  const end = text.indexOf(table.end)
  if (start < 0 || end < start) {
    return []
  }
  return text
    .slice(start + table.start.length, end)
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) =>
      line
        .slice(1, line.lastIndexOf("|"))
        .split("|")
        .map((cell) => cell.trim()),
    )
}

export function rewriteMarkedTable(text: string, table: MarkedTable): string {
  const body = [
    `| ${table.columns.join(" | ")} |`,
    `| ${table.columns.map(() => "---").join(" | ")} |`,
    ...table.rows.map((cells) => `| ${cells.join(" | ")} |`),
  ].join("\n")
  return rewriteBetweenMarks(text, table, body)
}

/** 印に挟まれた範囲を、前後に空行を1つずつ置いた `body` に書き直す。印が無ければ変えない。 */
export function rewriteBetweenMarks(
  text: string,
  marks: Pick<MarkedTable, "start" | "end">,
  body: string,
): string {
  const start = text.indexOf(marks.start)
  const end = text.indexOf(marks.end)
  if (start < 0 || end < start) {
    return text
  }
  return `${text.slice(0, start + marks.start.length)}\n\n${body}\n\n${text.slice(end)}`
}
