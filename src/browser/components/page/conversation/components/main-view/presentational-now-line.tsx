// 狭い画面の流れの末尾のいまの行。1行目は走っている手順（再試行の札もここ）、2行目はバックグラウンドタスク。
// 頭の丸は CSS で描き、読み上げに乗せない。秒が毎秒替わるので `role="status"` は付けない。

import clsx from "clsx"
import type { ReactElement } from "react"

import type { NowLine } from "./domain/now-line.ts"
import styles from "./main-view.module.css"

export function PresentationalNowLine(props: { readonly line: NowLine }): ReactElement | undefined {
  const { line } = props
  if (line.kind === "none") {
    return undefined
  }
  const { lead, background } = line

  return (
    <section aria-label="いまの手順" className={styles["now-line"]}>
      <p className={clsx(styles["now-line-row"], lead.mono && styles["is-mono"])}>
        <span className={styles["now-line-text"]}>{lead.text}</span>
        {lead.retry.kind === "retrying" && (
          <span className={styles["now-line-retry"]} title={lead.retry.detail}>
            {lead.retry.label}
          </span>
        )}
      </p>
      {background !== undefined && (
        <p className={clsx(styles["now-line-row"], styles["is-background"])}>
          <span className={styles["now-line-text"]}>{background.text}</span>
        </p>
      )}
    </section>
  )
}
