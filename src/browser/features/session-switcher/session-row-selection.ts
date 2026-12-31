// セッションの一覧の行のうち、選んでいる1件と、その前後の行を求める。別のウィンドウで使用中の行は選べない。

import type { SessionListRow } from "./session-switcher-row.ts"

/** 行どうしを見分ける値。セッションの行とレポートだけの行で重ならない。 */
export function sessionRowKey(row: SessionListRow): string {
  return row.kind === "session" ? row.sessionId : row.key
}

export function isSelectable(row: SessionListRow): boolean {
  return row.kind === "report-only" || !row.occupiedElsewhere
}

/** 鍵の行。無いか選べなければ、切り替え先になる先頭の行、レポートだけの行、いまの行の順で最初に見つかるもの。 */
export function selectedSessionRow<Row extends SessionListRow>(
  rows: readonly Row[],
  key?: string,
): Row | undefined {
  const selectable = rows.filter(isSelectable)
  return (
    selectable.find((row) => sessionRowKey(row) === key) ??
    selectable.find((row) => row.kind === "session" && !row.current) ??
    selectable.find((row) => row.kind === "report-only") ??
    selectable[0]
  )
}

/** 探す欄で押したキーが選びを動かす向き。動かさないキーは 0。 */
export function selectionStepOf(event: {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
}): -1 | 0 | 1 {
  const ctrl = event.ctrlKey && !event.metaKey
  if (event.key === "ArrowDown" || (ctrl && event.key === "n")) {
    return 1
  }
  return event.key === "ArrowUp" || (ctrl && event.key === "p") ? -1 : 0
}

/** 鍵の行から `step` 行先の選べる行。端を越えるか、鍵の行が無ければ無い。 */
export function neighborSessionRow<Row extends SessionListRow>(
  rows: readonly Row[],
  key: string,
  step: number,
): Row | undefined {
  const selectable = rows.filter(isSelectable)
  const index = selectable.findIndex((row) => sessionRowKey(row) === key)
  return index === -1 ? undefined : selectable[index + step]
}
