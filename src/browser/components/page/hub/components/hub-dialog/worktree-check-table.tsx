// 作業ツリーの削除の検査の表。行ごとに状態の図柄（色）と、検査の名前と結果（地の字）を並べる。

import type { ReactElement } from "react"

import type { RemovalCheckRow } from "../../domain/worktree-removal.ts"
import styles from "./hub-dialog.module.css"

const CHECK_GLYPHS = {
  ok: "✓",
  warn: "!",
  ng: "✕",
  none: "–",
  pending: "",
} as const satisfies Record<RemovalCheckRow["mark"], string>

export function WorktreeCheckTable(props: {
  readonly rows: readonly RemovalCheckRow[]
}): ReactElement {
  return (
    <ul className={styles.checks}>
      {props.rows.map((row) => (
        <li key={row.label} className={styles.check} data-mark={row.mark}>
          <span className={styles["check-mark"]} aria-hidden="true">
            {CHECK_GLYPHS[row.mark]}
          </span>
          <span className={styles["check-label"]}>{row.label}</span>
          <span>{row.detail}</span>
        </li>
      ))}
    </ul>
  )
}
