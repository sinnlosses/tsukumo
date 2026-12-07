// 開始と終了の印のコメントに挟まれた Markdown の表を、読む・書き直す純粋関数。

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
  const start = text.indexOf(table.start)
  const end = text.indexOf(table.end)
  if (start < 0 || end < start) {
    return text
  }
  const body = [
    `| ${table.columns.join(" | ")} |`,
    `| ${table.columns.map(() => "---").join(" | ")} |`,
    ...table.rows.map((cells) => `| ${cells.join(" | ")} |`),
  ].join("\n")
  return `${text.slice(0, start + table.start.length)}\n\n${body}\n\n${text.slice(end)}`
}
