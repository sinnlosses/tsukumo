// 作業ツリーの検査の表。行ごとに状態の図柄（色）と、検査の名前と結果（地の字）を並べる。

import type { ReactElement } from "react"

import type { WorktreeCheckRow } from "../domain/worktree-removal.ts"
import styles from "./worktree-check-table.module.css"

const CHECK_GLYPHS = {
  ok: "✓",
  warn: "!",
  ng: "✕",
  none: "–",
  pending: "",
} as const satisfies Record<WorktreeCheckRow["mark"], string>

export function WorktreeCheckTable(props: {
  readonly checks: readonly WorktreeCheckRow[]
}): ReactElement {
  return (
    <ul className={styles["checks"]} aria-label="検査の結果">
      {props.checks.map(({ mark, label, detail }) => (
        <li key={label} className={styles["check"]} data-mark={mark}>
          <span className={styles["check-mark"]} aria-hidden="true">
            {CHECK_GLYPHS[mark]}
          </span>
          <span className={styles["check-text"]}>
            <span className={styles["check-label"]}>{label}</span>
            {detail !== "" && <span className={styles["check-detail"]}>{detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}
