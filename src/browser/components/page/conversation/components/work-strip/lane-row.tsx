// レーンの1行。印・タスク ID・題・小さな下線・今のフェーズの名前・役・位置を、列の幅をそろえて並べる。
// 下線は区間を見せるだけの飾りで、押せない。

import type { ReactElement } from "react"

import type { LaneRowModel } from "./domain/lane-row.ts"
import { LaneMark } from "./lane-mark.tsx"
import styles from "./work-strip.module.css"

export function LaneRow(props: { readonly row: LaneRowModel }): ReactElement {
  const { row } = props
  return (
    <span className={styles["work-strip-lane-row"]} data-status={row.status}>
      <LaneMark mark={row.mark} />
      <span className={styles["work-strip-lane-row-id"]}>{row.taskId}</span>
      <span className={styles["work-strip-lane-row-title"]} title={row.title}>
        {row.title}
      </span>
      <ol
        aria-hidden="true"
        className={styles["work-strip-lane-row-track"]}
        data-settle={row.status === "stopped" ? "stopped" : undefined}
      >
        {row.segments.map((segment) => (
          <li
            key={segment.key}
            className={styles["work-strip-lane-row-segment"]}
            data-row-segment={segment.state}
          />
        ))}
      </ol>
      <span className={styles["work-strip-lane-row-phase"]}>{row.phaseName}</span>
      <span className={styles["work-strip-lane-row-role"]}>{row.role}</span>
      <span className={styles["work-strip-lane-row-position"]}>{row.position}</span>
    </span>
  )
}
